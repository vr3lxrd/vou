package expr

import (
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"sort"
	"strings"
	"testing"

	"cel.dev/cel-go/cel"
	"cel.dev/cel-go/parser"

	"vou/internal/ir"
)

// Dicionário de sintaxe do editor (change vou-editor-syntax-helper). Estes
// testes garantem que o status de cada exemplo vem do compilador real e que o
// dicionário cobre todas as funções e macros do cel-go do go.mod.

const syntaxDictPath = "../../editor/src/app/syntax/cel-syntax.json"

type syntaxDict struct {
	VersaoCelgo string            `json:"versao_celgo"`
	Escopo      map[string]string `json:"escopo"`
	Categorias  []struct {
		ID     string `json:"id"`
		Titulo string `json:"titulo"`
	} `json:"categorias"`
	Celgo struct {
		Funcoes  []string          `json:"funcoes"`
		Macros   []string          `json:"macros"`
		Internos map[string]string `json:"internos"`
	} `json:"celgo"`
	Entradas []syntaxEntry `json:"entradas"`
}

type syntaxEntry struct {
	ID         string          `json:"id"`
	Categoria  string          `json:"categoria"`
	Titulo     string          `json:"titulo"`
	Sintaxe    string          `json:"sintaxe"`
	Descricao  string          `json:"descricao"`
	Status     string          `json:"status"`
	Observacao string          `json:"observacao"`
	Cobre      []string        `json:"cobre"`
	Exemplos   []syntaxExample `json:"exemplos"`
}

type syntaxExample struct {
	Cel            string `json:"cel"`
	Esperado       string `json:"esperado"`
	Erro           string `json:"erro"`
	Resultado      string `json:"resultado"`
	Escala         *int   `json:"escala"`
	Arredondamento string `json:"arredondamento"`
}

func loadSyntaxDict(t *testing.T) *syntaxDict {
	t.Helper()
	b, err := os.ReadFile(syntaxDictPath)
	if err != nil {
		t.Fatalf("lendo o dicionário: %v", err)
	}
	dec := json.NewDecoder(strings.NewReader(string(b)))
	dec.DisallowUnknownFields()
	var d syntaxDict
	if err := dec.Decode(&d); err != nil {
		t.Fatalf("dicionário inválido: %v", err)
	}
	return &d
}

var enumType = regexp.MustCompile(`^enum\((.+)\)$`)

func dictScope(t *testing.T, d *syntaxDict) testScope {
	t.Helper()
	sc := testScope{}
	for name, ty := range d.Escopo {
		if m := enumType.FindStringSubmatch(ty); m != nil {
			sc[name] = ir.Type{Kind: ir.Enum, Values: strings.Split(m[1], "|")}
			continue
		}
		switch k := ir.Kind(ty); k {
		case ir.Bool, ir.Int, ir.Decimal, ir.String:
			sc[name] = ir.Type{Kind: k}
		default:
			t.Fatalf("escopo: tipo desconhecido %q para %s", ty, name)
		}
	}
	return sc
}

// TestSyntaxDictShape confere a estrutura: campos obrigatórios, categorias,
// status e ids únicos.
func TestSyntaxDictShape(t *testing.T) {
	d := loadSyntaxDict(t)
	cats := map[string]bool{}
	for _, c := range d.Categorias {
		cats[c.ID] = true
	}
	ids := map[string]bool{}
	for _, e := range d.Entradas {
		where := e.ID
		if e.ID == "" || ids[e.ID] {
			t.Errorf("entrada %q: id vazio ou repetido", e.ID)
		}
		ids[e.ID] = true
		if !cats[e.Categoria] {
			t.Errorf("%s: categoria desconhecida %q", where, e.Categoria)
		}
		if e.Status != "aceito" && e.Status != "rejeitado" {
			t.Errorf("%s: status deve ser aceito ou rejeitado, veio %q", where, e.Status)
		}
		if e.Titulo == "" || e.Sintaxe == "" || e.Descricao == "" {
			t.Errorf("%s: titulo, sintaxe e descricao são obrigatórios", where)
		}
		if len(e.Exemplos) == 0 {
			t.Errorf("%s: precisa de ao menos um exemplo", where)
		}
		if e.Status == "rejeitado" && e.Observacao == "" {
			t.Errorf("%s: entrada rejeitada precisa de observacao", where)
		}
		// uma entrada rejeitada tem ao menos um exemplo rejeitado, e uma
		// aceita, ao menos um aceito
		want := map[string]string{"aceito": "aceita", "rejeitado": "rejeita"}[e.Status]
		found := false
		for _, x := range e.Exemplos {
			found = found || x.Esperado == want
		}
		if !found {
			t.Errorf("%s: status %s sem nenhum exemplo %q", where, e.Status, want)
		}
	}
}

// TestSyntaxDictExamples compila cada exemplo com expr.Compile e compara com o
// esperado declarado. Exemplos com resultado também são avaliados pelo
// interpretador do IR.
func TestSyntaxDictExamples(t *testing.T) {
	d := loadSyntaxDict(t)
	sc := dictScope(t, d)
	for _, e := range d.Entradas {
		for i, x := range e.Exemplos {
			name := fmt.Sprintf("%s#%d %s", e.ID, i, x.Cel)
			mode := x.Arredondamento
			if mode == "" {
				mode = "half_up"
			}
			got, err := Compile(x.Cel, sc, mode)
			switch x.Esperado {
			case "aceita":
				if err != nil {
					t.Errorf("%s: declarado como aceita, mas o compilador rejeitou: %v", name, err)
					continue
				}
			case "rejeita":
				if err == nil {
					t.Errorf("%s: declarado como rejeita, mas o compilador aceitou", name)
				} else if x.Erro != "" && !strings.Contains(err.Error(), x.Erro) {
					t.Errorf("%s: mensagem do compilador %q não contém %q", name, err.Error(), x.Erro)
				}
				if x.Resultado != "" {
					t.Errorf("%s: exemplo rejeitado não pode ter resultado", name)
				}
				continue
			default:
				t.Errorf("%s: esperado deve ser aceita ou rejeita, veio %q", name, x.Esperado)
				continue
			}
			if x.Erro != "" {
				t.Errorf("%s: exemplo aceito não pode ter erro", name)
			}
			if x.Resultado == "" {
				continue
			}
			if refs := ir.Refs(got); len(refs) > 0 {
				t.Errorf("%s: exemplo com resultado não pode ler nomes (%s)", name, refs[0].NS+"."+refs[0].Name)
				continue
			}
			if res := evalExample(got, mode, x.Escala); res != x.Resultado {
				t.Errorf("%s: resultado declarado %s, o interpretador deu %s", name, x.Resultado, res)
			}
		}
	}
}

// evalExample avalia uma expressão sem referências numa política mínima de um
// nó, com o output do tipo da expressão.
func evalExample(e ir.Expr, rounding string, scale *int) string {
	t := e.Ty()
	if t.IsNumeric() {
		t = ir.Type{Kind: ir.Decimal}
	}
	out := ir.Field{NS: ir.NSOutput, Name: "r", Type: t, Scale: scale}
	prog := &ir.Program{
		Rounding:     rounding,
		OnUnresolved: "error",
		Outputs:      []ir.Field{out},
		Flow: []ir.Node{{
			ID:   "exemplo",
			Type: "expression",
			Set:  []ir.Assign{{NS: ir.NSOutput, Name: "r", T: t, X: e}},
		}},
	}
	res, _, err := prog.Interpret(map[string]any{})
	if err != nil {
		return "evaluation_error"
	}
	return fmt.Sprint(res["r"])
}

// TestSyntaxDictCoverage confere que a lista de nomes do dicionário é a do
// cel-go em uso e que cada função ou macro tem uma entrada (ou é interna).
func TestSyntaxDictCoverage(t *testing.T) {
	d := loadSyntaxDict(t)

	env, err := cel.NewEnv(cel.StdLib())
	if err != nil {
		t.Fatal(err)
	}
	var fns []string
	for name := range env.Functions() {
		fns = append(fns, name)
	}
	macroSet := map[string]bool{}
	for _, m := range parser.AllMacros {
		macroSet[m.Function()] = true
	}
	var macros []string
	for m := range macroSet {
		macros = append(macros, m)
	}

	diffNames(t, "funções", fns, d.Celgo.Funcoes)
	diffNames(t, "macros", macros, d.Celgo.Macros)

	covered := map[string]string{}
	for _, e := range d.Entradas {
		for _, n := range e.Cobre {
			if prev, ok := covered[n]; ok {
				t.Errorf("%q coberto por duas entradas: %s e %s", n, prev, e.ID)
			}
			covered[n] = e.ID
		}
	}
	var missing []string
	for _, n := range append(append([]string{}, fns...), macros...) {
		_, isInternal := d.Celgo.Internos[n]
		if covered[n] == "" && !isInternal {
			missing = append(missing, n)
		}
	}
	sort.Strings(missing)
	if len(missing) > 0 {
		t.Errorf("nomes do cel-go sem entrada no dicionário: %s", strings.Join(missing, ", "))
	}
	all := map[string]bool{}
	for _, n := range append(append([]string{}, fns...), macros...) {
		all[n] = true
	}
	for n, id := range covered {
		if !all[n] {
			t.Errorf("entrada %s cobre %q, que não existe no cel-go %s", id, n, d.VersaoCelgo)
		}
	}
}

func diffNames(t *testing.T, kind string, actual, declared []string) {
	t.Helper()
	a, b := map[string]bool{}, map[string]bool{}
	for _, n := range actual {
		a[n] = true
	}
	for _, n := range declared {
		b[n] = true
	}
	var extra, gone []string
	for n := range a {
		if !b[n] {
			extra = append(extra, n)
		}
	}
	for n := range b {
		if !a[n] {
			gone = append(gone, n)
		}
	}
	sort.Strings(extra)
	sort.Strings(gone)
	if len(extra) > 0 {
		t.Errorf("%s do cel-go fora de celgo no dicionário: %s", kind, strings.Join(extra, ", "))
	}
	if len(gone) > 0 {
		t.Errorf("%s listadas no dicionário que o cel-go não tem: %s", kind, strings.Join(gone, ", "))
	}
}

var celgoRequire = regexp.MustCompile(`(?m)^\s*(?:require\s+)?cel\.dev/cel-go\s+(v\S+)`)

// TestSyntaxDictCelgoVersion falha quando a versão do cel-go no go.mod muda
// sem que o dicionário seja revisado (versao_celgo).
func TestSyntaxDictCelgoVersion(t *testing.T) {
	d := loadSyntaxDict(t)
	b, err := os.ReadFile("../../go.mod")
	if err != nil {
		t.Fatal(err)
	}
	m := celgoRequire.FindSubmatch(b)
	if m == nil {
		t.Fatal("cel.dev/cel-go não encontrado no go.mod")
	}
	if got := string(m[1]); got != d.VersaoCelgo {
		t.Errorf("go.mod usa cel-go %s, mas o dicionário documenta %s: revise cel-syntax.json e atualize versao_celgo", got, d.VersaoCelgo)
	}
}
