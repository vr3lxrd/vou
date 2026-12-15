package compile

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"vou/internal/codegen"
	"vou/internal/ir"
)

const skeleton = `apiVersion: vou/v1
kind: Policy
metadata: {product: p, version: "1"}
@ROUNDING@
@ONUNRES@
inputs:
@INPUTS@
@VARS@
outputs:
@OUTPUTS@
flow:
@FLOW@
`

var defaults = map[string]string{
	"@ROUNDING@": "rounding: half_up",
	"@ONUNRES@":  "on_unresolved: default",
	"@INPUTS@": `  score: {type: decimal}
  pa: {type: decimal}
  canal: {type: enum, values: [app, loja]}`,
	"@VARS@":    "",
	"@OUTPUTS@": "  taxa: {type: decimal, default: 0.18}",
	"@FLOW@": `  - id: r1
    type: rule
    when: input.score > 0.6 || input.pa < 12000
    then: {output.taxa: 0.12}`,
}

func mk(over map[string]string) string {
	s := skeleton
	for k, v := range defaults {
		if o, ok := over[k]; ok {
			v = o
		}
		s = strings.ReplaceAll(s, k, v)
	}
	return s
}

func write(t *testing.T, name, content string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), name)
	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func ok(t *testing.T, over map[string]string) *Result {
	t.Helper()
	r := Check(write(t, "policy.yaml", mk(over)))
	if r.Prog == nil {
		t.Fatalf("esperava política válida, erros:\n%s", r.Diags)
	}
	return r
}

func bad(t *testing.T, over map[string]string, wants ...string) *Result {
	t.Helper()
	r := Check(write(t, "policy.yaml", mk(over)))
	if r.Prog != nil {
		t.Fatalf("esperava erro, mas a política foi aceita")
	}
	got := r.Diags.String()
	for _, w := range wants {
		if !strings.Contains(got, w) {
			t.Errorf("diagnóstico sem %q:\n%s", w, got)
		}
	}
	return r
}

func flow(s string) map[string]string { return map[string]string{"@FLOW@": s} }

func TestMinimalPolicy(t *testing.T) { ok(t, nil) }

func TestJSONAndYAMLSameIR(t *testing.T) {
	yamlPath := write(t, "a.yaml", mk(nil))
	jsonPolicy := `{"apiVersion":"vou/v1","kind":"Policy","metadata":{"product":"p","version":"1"},
	"rounding":"half_up","on_unresolved":"default",
	"inputs":{"score":{"type":"decimal"},"pa":{"type":"decimal"},"canal":{"type":"enum","values":["app","loja"]}},
	"outputs":{"taxa":{"type":"decimal","default":0.18}},
	"flow":[{"id":"r1","type":"rule","when":"input.score > 0.6 || input.pa < 12000","then":{"output.taxa":0.12}}]}`
	jsonPath := write(t, "a.json", jsonPolicy)
	ra, rb := Check(yamlPath), Check(jsonPath)
	if ra.Prog == nil || rb.Prog == nil {
		t.Fatalf("yaml:\n%s\njson:\n%s", ra.Diags, rb.Diags)
	}
	fa, _ := codegen.Generate(ra.Prog)
	fb, _ := codegen.Generate(rb.Prog)
	norm := func(b []byte, d string) string { return strings.ReplaceAll(string(b), d, "DIGEST") }
	if norm(fa["policy/policy_gen.go"], ra.Prog.Digest) != norm(fb["policy/policy_gen.go"], rb.Prog.Digest) {
		t.Error("YAML e JSON deveriam gerar o mesmo código")
	}
}

func TestUnsupportedExtension(t *testing.T) {
	r := Check(write(t, "policy.toml", "x=1"))
	if r.Prog != nil || !strings.Contains(r.Diags.String(), ".yaml") {
		t.Errorf("esperava rejeição listando formatos aceitos: %s", r.Diags)
	}
}

func TestUnknownTopLevelField(t *testing.T) {
	src := mk(nil) + "rulez: []\n"
	r := Check(write(t, "policy.yaml", src))
	if r.Prog != nil || !strings.Contains(r.Diags.String(), "rulez") {
		t.Errorf("esperava erro apontando rulez: %s", r.Diags)
	}
}

func TestEnumWithoutValues(t *testing.T) {
	bad(t, map[string]string{"@INPUTS@": "  score: {type: decimal}\n  canal: {type: enum}"}, "enum", "values")
}

func TestIncompatibleDefault(t *testing.T) {
	bad(t, map[string]string{"@OUTPUTS@": `  taxa: {type: decimal, default: "alta"}`}, "default incompatível")
}

func TestUndeclaredName(t *testing.T) {
	bad(t, flow(`  - id: n1
    type: rule
    when: input.renda > 1
    then: {output.taxa: 0.1}`), "input.renda", "n1")
}

func TestAssignToInput(t *testing.T) {
	bad(t, flow(`  - id: n1
    type: expression
    set: {input.score: 0.1}`), "somente leitura")
}

func TestUnsupportedMacro(t *testing.T) {
	bad(t, flow(`  - id: n1
    type: rule
    when: input.lista.exists(x, x > 1)
    then: {output.taxa: 0.1}`), "não suportada", "n1")
}

func TestDuplicateIDs(t *testing.T) {
	bad(t, flow(`  - id: a
    type: expression
    set: {output.taxa: 0.1}
  - id: a
    type: expression
    set: {output.taxa: 0.2}`), "id duplicado")
}

func TestOutputOverwriteIsValid(t *testing.T) {
	ok(t, flow(`  - id: grade_taxa
    type: expression
    set: {output.taxa: 0.3}
  - id: ajuste_final
    type: expression
    set: {output.taxa: "min(output.taxa, 0.25)"}`))
}

func TestRuleWithElse(t *testing.T) {
	ok(t, flow(`  - id: r
    type: rule
    when: input.score > 0.6
    then: {output.taxa: 0.12}
    else: {output.taxa: 0.18}`))
}

func TestNonBoolCondition(t *testing.T) {
	bad(t, flow(`  - id: r
    type: rule
    when: input.pa + 1
    then: {output.taxa: 0.12}`), "bool")
}

func TestValidTable(t *testing.T) {
	ok(t, flow(`  - id: t
    type: decision_table
    hit_policy: first
    inputs: [input.score, input.pa]
    outputs: [output.taxa]
    rules:
      - ["> 0.6", "-", 0.12]
      - ["-", "-", 0.18]`))
}

func TestTableWrongColumns(t *testing.T) {
	bad(t, flow(`  - id: t
    type: decision_table
    hit_policy: first
    inputs: [input.score, input.pa, input.canal]
    outputs: [output.taxa]
    rules:
      - ["> 0.6", "-", 0.12]`), "[nó t]", "linha 0", "esperado 4")
}

func TestTableCellForms(t *testing.T) {
	ok(t, flow(`  - id: t
    type: decision_table
    hit_policy: unique
    inputs: [input.score, input.canal]
    outputs: [output.taxa]
    rules:
      - ["[0, 0.5)", app, 0.1]
      - ["[0.5, 0.8]", "in [\"app\", \"loja\"]", 0.2]
      - ["> 0.8", "-", 0.3]
      - ["< 0", "-", 0.4]`))
}

func TestOnUnresolvedDefaultNeedsDefault(t *testing.T) {
	bad(t, map[string]string{"@OUTPUTS@": "  taxa: {type: decimal}"}, "taxa", "default")
}

func TestMissingOnUnresolved(t *testing.T) {
	bad(t, map[string]string{"@ONUNRES@": ""}, "on_unresolved")
}

func TestMissingRounding(t *testing.T) {
	bad(t, map[string]string{"@ROUNDING@": ""}, "rounding")
}

func TestInvalidRoundingListsModes(t *testing.T) {
	bad(t, map[string]string{"@ROUNDING@": "rounding: ceiling"}, "half_up", "half_even", "down")
}

func TestScaleAndRounding(t *testing.T) {
	ok(t, map[string]string{"@OUTPUTS@": "  taxa: {type: decimal, default: 0.18, scale: 2, rounding: down}"})
	bad(t, map[string]string{"@OUTPUTS@": "  taxa: {type: decimal, default: 0.18}\n  nome: {type: string, default: x, scale: 2}"}, "scale")
	bad(t, map[string]string{"@OUTPUTS@": "  taxa: {type: decimal, default: 0.18, rounding: down}"}, "exige `scale`")
}

func TestMultipleStructuralErrors(t *testing.T) {
	src := "apiVersion: vou/v1\nkind: Policy\nmetadata: {product: p, version: \"1\"}\ninputs:\n  a: {type: int}\nflow:\n  - id: x\n    type: expression\n    set: {output.t: 1}\n"
	r := Check(write(t, "policy.yaml", src))
	d := r.Diags.String()
	for _, w := range []string{"outputs", "on_unresolved", "rounding"} {
		if !strings.Contains(d, w) {
			t.Errorf("faltou erro sobre %s:\n%s", w, d)
		}
	}
}

func TestTypeErrors(t *testing.T) {
	bad(t, flow(`  - id: n
    type: expression
    set: {output.taxa: '"alta"'}`), "[nó n]", "decimal", "string")
	bad(t, flow(`  - id: n
    type: rule
    when: input.canal == "site"
    then: {output.taxa: 0.1}`), "site")
}

func TestDefiniteAssignment(t *testing.T) {
	vars := map[string]string{"@VARS@": "vars:\n  segmento: {type: string}", "@FLOW@": `  - id: a
    type: rule
    when: input.score > 0.5
    then: {var.segmento: '"prime"'}
  - id: b
    type: rule
    when: var.segmento == "prime"
    then: {output.taxa: 0.1}`}
	bad(t, vars, "[nó b]", "var.segmento")

	// com else nos dois caminhos é válido
	vars["@FLOW@"] = `  - id: a
    type: rule
    when: input.score > 0.5
    then: {var.segmento: '"prime"'}
    else: {var.segmento: '"std"'}
  - id: b
    type: rule
    when: var.segmento == "prime"
    then: {output.taxa: 0.1}`
	ok(t, vars)

	// default declarado também resolve
	vars["@VARS@"] = "vars:\n  segmento: {type: string, default: std}"
	vars["@FLOW@"] = `  - id: b
    type: rule
    when: var.segmento == "prime"
    then: {output.taxa: 0.1}`
	ok(t, vars)
}

func TestOutOfOrderDependency(t *testing.T) {
	over := map[string]string{"@VARS@": "vars:\n  x: {type: decimal}", "@FLOW@": `  - id: a
    type: expression
    set: {output.taxa: "var.x * 2"}
  - id: b
    type: expression
    set: {var.x: 1}`}
	bad(t, over, "dependência fora de ordem", "a", "b")
}

func TestTableFullAssignment(t *testing.T) {
	over := map[string]string{"@VARS@": "vars:\n  x: {type: decimal}", "@FLOW@": `  - id: t
    type: decision_table
    hit_policy: first
    inputs: [input.score]
    outputs: [var.x]
    rules:
      - ["> 0.5", 1]
  - id: use
    type: expression
    set: {output.taxa: "var.x"}`}
	bad(t, over, "var.x")
	over["@FLOW@"] = strings.Replace(over["@FLOW@"], `      - ["> 0.5", 1]`, `      - ["> 0.5", 1]
      - ["-", 2]`, 1)
	ok(t, over)
}

func TestUniqueOverlap(t *testing.T) {
	bad(t, flow(`  - id: t
    type: decision_table
    hit_policy: unique
    inputs: [input.score, input.pa]
    outputs: [output.taxa]
    rules:
      - ["> 0.6", "-", 0.1]
      - ["> 0.8", "< 12000", 0.2]`), "unique", "0 e 1")
}

func TestFirstUnreachableWarning(t *testing.T) {
	r := ok(t, flow(`  - id: t
    type: decision_table
    hit_policy: first
    inputs: [input.score, input.pa]
    outputs: [output.taxa]
    rules:
      - ["-", "-", 0.1]
      - ["> 0.8", "-", 0.2]`))
	if !strings.Contains(r.Diags.String(), "inalcançável") || r.Diags.HasErrors() {
		t.Errorf("esperava só aviso de linha inalcançável: %s", r.Diags)
	}
}

func TestCodegenDeterministic(t *testing.T) {
	r := Check("../../examples/credito-pessoal/policy.json")
	if r.Prog == nil {
		t.Fatal(r.Diags)
	}
	var prev map[string][]byte
	for i := 0; i < 3; i++ {
		files, err := codegen.Generate(r.Prog)
		if err != nil {
			t.Fatal(err)
		}
		if prev != nil {
			for k, v := range files {
				if string(prev[k]) != string(v) {
					t.Fatalf("%s difere entre execuções", k)
				}
			}
		}
		prev = files
	}
}

var _ = ir.NSInput

func find(r *Result, path string) *diagT {
	for _, d := range r.Diags {
		if d.Path == path {
			return &diagT{d.Code, d.Node, d.Line, d.Col, d.Msg}
		}
	}
	return nil
}

type diagT struct {
	Code, Node string
	Line, Col  int
	Msg        string
}

func TestDiagnosticPaths(t *testing.T) {
	table := func(rows string) map[string]string {
		return flow(`  - id: pre
    type: expression
    set: {output.taxa: 0.1}
  - id: outro
    type: expression
    set: {output.taxa: 0.1}
  - id: grade
    type: decision_table
    hit_policy: unique
    inputs: [input.score, input.pa]
    outputs: [output.taxa]
    rules:
` + rows)
	}
	// erro de célula de condição: flow[2].rules[1][1]
	r := bad(t, table(`      - ["> 0.6", "< 5", 0.1]
      - ["> 0.7", "> abc", 0.2]`))
	d := find(r, "flow[2].rules[1][1]")
	if d == nil || d.Code != "cell.invalid" || d.Node != "grade" || d.Line == 0 || d.Col == 0 {
		t.Errorf("célula inválida: %+v\n%s", d, r.Diags)
	}
	// erro de tipo na célula de saída: coluna 2
	r = bad(t, table(`      - ["> 0.6", "< 5", '"x"']`))
	if d := find(r, "flow[2].rules[0][2]"); d == nil || d.Code != "type.mismatch" {
		t.Errorf("saída: %+v\n%s", d, r.Diags)
	}
	// sobreposição em unique: flow[2].rules[1]
	r = bad(t, table(`      - ["> 0.6", "-", 0.1]
      - ["> 0.8", "< 12000", 0.2]`))
	if d := find(r, "flow[2].rules[1]"); d == nil || d.Code != "table.overlap" {
		t.Errorf("overlap: %+v", d)
	}
	// aviso de linha inalcançável
	r = ok(t, flow(`  - id: g
    type: decision_table
    hit_policy: first
    inputs: [input.score]
    outputs: [output.taxa]
    rules:
      - ["-", 0.1]
      - ["> 1", 0.2]`))
	if d := find(r, "flow[0].rules[1]"); d == nil || d.Code != "table.unreachable" {
		t.Errorf("unreachable: %+v", d)
	}
	// when, atribuição e dependência fora de ordem
	r = bad(t, flow(`  - id: a
    type: rule
    when: input.pa + 1
    then: {output.taxa: 0.1}`))
	if d := find(r, "flow[0].when"); d == nil || d.Code != "node.when_type" || d.Node != "a" {
		t.Errorf("when: %+v", d)
	}
	r = bad(t, map[string]string{"@VARS@": "vars:\n  x: {type: decimal}", "@FLOW@": `  - id: a
    type: expression
    set: {output.taxa: "var.x * 2"}
  - id: b
    type: expression
    set: {var.x: 1}`})
	if d := find(r, `flow[0].set["output.taxa"]`); d == nil || d.Code != "flow.out_of_order" || d.Line == 0 {
		t.Errorf("out_of_order: %+v\n%s", d, r.Diags)
	}
	// erro estrutural também traz código e caminho
	r = bad(t, flow(`  - id: a
    type: rule
    then: {output.taxa: 0.1}`))
	if d := find(r, "flow[0]"); d == nil || d.Code != "schema.required" || d.Node != "a" {
		t.Errorf("schema: %+v\n%s", d, r.Diags)
	}
}
