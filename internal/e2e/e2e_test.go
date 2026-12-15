// Package e2e contém os testes de integração do serviço de decisão gerado:
// compila políticas reais, sobe o binário e exercita o contrato HTTP.
package e2e

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"vou/internal/codegen"
	"vou/internal/compile"
	"vou/internal/ir"
	"vou/internal/runner"
	"vou/internal/testfile"
	"vou/runtime"
)

const policyHalfUp = `apiVersion: vou/v1
kind: Policy
metadata: {product: e2e-a, version: "1"}
rounding: half_up
on_unresolved: default
inputs:
  a: {type: decimal}
  b: {type: decimal}
  pa: {type: decimal, min: 0, max: 100000}
  n: {type: int, min: 0, max: 100}
  canal: {type: enum, values: [app, loja]}
  flag: {type: bool, required: false, default: false}
vars:
  parcela: {type: decimal}
  seg: {type: string, default: std}
outputs:
  soma: {type: decimal, default: 0}
  valor: {type: decimal, scale: 2, default: 0}
  iof: {type: decimal, scale: 2, rounding: down, default: 0}
  taxa: {type: decimal, scale: 4, default: 0.12}
  taxa2: {type: decimal, scale: 2, default: 0.185}
  total: {type: decimal, default: 0}
  quociente: {type: decimal, default: 0}
  nome: {type: string, default: x}
  grade: {type: decimal, default: 0}
  ok: {type: bool, default: false}
flow:
  - id: soma
    type: expression
    set:
      output.soma: input.a + input.b
      output.valor: input.pa
  - id: iof
    type: expression
    set:
      output.iof: 3.789
      output.taxa: 0.12
  - id: parcela
    type: expression
    set:
      var.parcela: round(input.pa / 12, 2)
      output.total: var.parcela * 12
  - id: nome_rule
    type: rule
    when: input.a > 5
    then: {output.nome: '"big"', var.seg: '"prime"'}
  - id: grade
    type: decision_table
    hit_policy: first
    inputs: [var.seg, input.canal, input.n]
    outputs: [output.grade]
    rules:
      - [prime, app, "> 50", 1]
      - [prime, "-", "-", 2]
      - ["-", loja, "[10, 20)", 3]
      - ["-", "-", "in [1, 2]", 4]
  - id: divisao
    type: rule
    when: input.n == 99
    then: {output.quociente: input.a / input.b}
  - id: flagrule
    type: rule
    when: input.flag
    then: {output.ok: true}
`

const policyHalfEven = `apiVersion: vou/v1
kind: Policy
metadata: {product: e2e-b, version: "1"}
rounding: half_even
on_unresolved: default
inputs:
  pa: {type: decimal}
outputs:
  valor: {type: decimal, scale: 2, default: 0}
flow:
  - id: v
    type: expression
    set: {output.valor: input.pa}
`

const policyError = `apiVersion: vou/v1
kind: Policy
metadata: {product: e2e-c, version: "1"}
rounding: half_up
on_unresolved: error
inputs:
  a: {type: decimal}
  b: {type: decimal}
outputs:
  taxa: {type: decimal}
  q: {type: decimal}
flow:
  - id: t
    type: rule
    when: input.a > 0
    then: {output.taxa: 0.1}
  - id: q
    type: rule
    when: input.b != 1
    then: {output.q: input.a / input.b}
`

var (
	mu    sync.Mutex
	built = map[string]*built1{}
)

type built1 struct {
	prog *ir.Program
	ws   *runner.Workspace
}

func build(t *testing.T, src string) *built1 {
	t.Helper()
	mu.Lock()
	defer mu.Unlock()
	if b, ok := built[src]; ok {
		return b
	}
	dir, err := os.MkdirTemp("", "vou-e2e-")
	if err != nil {
		t.Fatal(err)
	}
	pp := filepath.Join(dir, "policy.yaml")
	if err := os.WriteFile(pp, []byte(src), 0o644); err != nil {
		t.Fatal(err)
	}
	res := compile.Check(pp)
	if res.Prog == nil {
		t.Fatalf("política inválida:\n%s", res.Diags)
	}
	files, err := codegen.Generate(res.Prog)
	if err != nil {
		t.Fatal(err)
	}
	wd := filepath.Join(dir, "gen")
	if err := runner.Materialize(wd, files); err != nil {
		t.Fatal(err)
	}
	ws, err := runner.Build(wd)
	if err != nil {
		t.Fatal(err)
	}
	b := &built1{prog: res.Prog, ws: ws}
	built[src] = b
	return b
}

func TestMain(m *testing.M) {
	code := m.Run()
	mu.Lock()
	for _, b := range built {
		os.RemoveAll(filepath.Dir(b.ws.Dir))
	}
	mu.Unlock()
	os.Exit(code)
}

type server struct {
	url string
	cmd *exec.Cmd
}

func start(t *testing.T, b *built1) *server {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := l.Addr().(*net.TCPAddr).Port
	l.Close()
	cmd := exec.Command(b.ws.ServerBin)
	cmd.Env = append(os.Environ(), fmt.Sprintf("PORT=%d", port))
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { cmd.Process.Kill(); cmd.Wait() })
	s := &server{url: fmt.Sprintf("http://127.0.0.1:%d", port), cmd: cmd}
	for i := 0; i < 100; i++ {
		if r, err := http.Get(s.url + "/healthz"); err == nil {
			r.Body.Close()
			return s
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatal("servidor não ficou pronto")
	return nil
}

type reply struct {
	Status int
	Raw    string
	Body   struct {
		Output map[string]json.RawMessage `json:"output"`
		Trace  []map[string]any           `json:"trace"`
		Error  *struct {
			Code       string   `json:"code"`
			Node       string   `json:"node"`
			Unresolved []string `json:"unresolved"`
			Violations []struct {
				Field   string `json:"field"`
				Message string `json:"message"`
			} `json:"violations"`
		} `json:"error"`
		Policy map[string]string `json:"policy"`
	}
}

func (s *server) decide(t *testing.T, body string) reply {
	t.Helper()
	resp, err := http.Post(s.url+"/decide", "application/json", strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	r := reply{Status: resp.StatusCode, Raw: string(raw)}
	if err := json.Unmarshal(raw, &r.Body); err != nil {
		t.Fatalf("resposta inválida %q: %v", raw, err)
	}
	return r
}

func (r reply) out(name string) string { return string(r.Body.Output[name]) }

func TestDecisionSuccessAndPolicyID(t *testing.T) {
	b := build(t, policyHalfUp)
	s := start(t, b)
	r := s.decide(t, `{"a":0.1,"b":0.2,"pa":1000,"n":5,"canal":"app"}`)
	if r.Status != 200 {
		t.Fatalf("status %d: %s", r.Status, r.Raw)
	}
	if r.Body.Policy["product"] != "e2e-a" || r.Body.Policy["version"] != "1" || r.Body.Policy["digest"] != b.prog.Digest {
		t.Errorf("identificação da política: %v", r.Body.Policy)
	}
	for _, k := range []string{"soma", "valor", "iof", "taxa", "taxa2", "total", "nome", "grade", "ok"} {
		if _, ok := r.Body.Output[k]; !ok {
			t.Errorf("output %s ausente", k)
		}
	}
}

func TestDecimalExactAndRounding(t *testing.T) {
	s := start(t, build(t, policyHalfUp))

	// soma decimal exata
	r := s.decide(t, `{"a":0.1,"b":0.2,"pa":1000,"n":5,"canal":"app"}`)
	if got := r.out("soma"); got != "0.3" {
		t.Errorf("soma = %s", got)
	}
	// zeros à direita
	if got := r.out("taxa"); got != "0.1200" {
		t.Errorf("taxa = %s", got)
	}
	// truncamento por output (3.789 → 3.78)
	if got := r.out("iof"); got != "3.78" {
		t.Errorf("iof = %s", got)
	}
	// round intermediário: parcela 83.33 × 12 = 999.96
	if got := r.out("total"); got != "999.96" {
		t.Errorf("total = %s", got)
	}
	// default também é arredondado (0.185 → 0.19) e marcado como defaulted
	if got := r.out("taxa2"); got != "0.19" {
		t.Errorf("taxa2 = %s", got)
	}
	foundDefault := false
	for _, e := range r.Body.Trace {
		if e["type"] == "default" && e["outcome"] == "defaulted" && e["id"] == "output.taxa2" {
			foundDefault = true
		}
	}
	if !foundDefault {
		t.Errorf("trace deveria indicar taxa2 como defaulted: %v", r.Body.Trace)
	}

	// half_up: 10.125 → 10.13, e o trace registra antes e depois
	r = s.decide(t, `{"a":1,"b":1,"pa":10.125,"n":5,"canal":"app"}`)
	if got := r.out("valor"); got != "10.13" {
		t.Errorf("half_up valor = %s", got)
	}
	var rounded map[string]any
	for _, e := range r.Body.Trace {
		if e["type"] == "rounding" && e["id"] == "output.valor" {
			rounded = e
		}
	}
	if rounded == nil || fmt.Sprint(rounded["before"]) != "10.125" || fmt.Sprint(rounded["after"]) != "10.13" {
		t.Errorf("trace de arredondamento: %v", rounded)
	}

	// half_even: 10.125 → 10.12
	se := start(t, build(t, policyHalfEven))
	r = se.decide(t, `{"pa":10.125}`)
	if got := r.out("valor"); got != "10.12" {
		t.Errorf("half_even valor = %s", got)
	}
}

func TestTraceAndTables(t *testing.T) {
	s := start(t, build(t, policyHalfUp))
	r := s.decide(t, `{"a":10,"b":2,"pa":100,"n":60,"canal":"app"}`)
	if r.Status != 200 {
		t.Fatal(r.Raw)
	}
	byID := map[string]map[string]any{}
	for _, e := range r.Body.Trace {
		byID[fmt.Sprint(e["id"])] = e
	}
	rule := byID["nome_rule"]
	if rule["type"] != "rule" || rule["outcome"] != "then" {
		t.Errorf("trace da regra: %v", rule)
	}
	if as, _ := rule["assignments"].(map[string]any); as["output.nome"] != "big" || as["var.seg"] != "prime" {
		t.Errorf("assignments: %v", rule["assignments"])
	}
	// encadeamento via var: seg = prime, canal app, n 60 → linha 0
	if g := byID["grade"]; fmt.Sprint(g["row"]) != "0" || g["outcome"] != "row" {
		t.Errorf("tabela: %v", g)
	}
	if r.out("grade") != "1" {
		t.Errorf("grade = %s", r.out("grade"))
	}
	// regra sem else: skipped
	if byID["flagrule"]["outcome"] != "skipped" {
		t.Errorf("flagrule: %v", byID["flagrule"])
	}
	// primeira linha que casa: prime + loja cai na linha 1
	r = s.decide(t, `{"a":10,"b":2,"pa":100,"n":60,"canal":"loja"}`)
	if r.out("grade") != "2" {
		t.Errorf("grade = %s", r.out("grade"))
	}
	// seg padrão: linha 2 (loja, n em [10,20))
	r = s.decide(t, `{"a":1,"b":2,"pa":100,"n":10,"canal":"loja"}`)
	if r.out("grade") != "3" {
		t.Errorf("grade = %s", r.out("grade"))
	}
	// sem linha que case → no_match e sem atribuição (default 0)
	r = s.decide(t, `{"a":1,"b":2,"pa":100,"n":30,"canal":"app"}`)
	for _, e := range r.Body.Trace {
		if e["id"] == "grade" && e["outcome"] != "no_match" {
			t.Errorf("esperava no_match: %v", e)
		}
	}
	if r.out("grade") != "0" {
		t.Errorf("grade = %s", r.out("grade"))
	}
}

func TestDeterminism(t *testing.T) {
	s := start(t, build(t, policyHalfUp))
	body := `{"a":10,"b":2,"pa":100.555,"n":60,"canal":"app"}`
	a, b := s.decide(t, body), s.decide(t, body)
	if a.Raw != b.Raw {
		t.Errorf("respostas diferentes:\n%s\n%s", a.Raw, b.Raw)
	}
}

func TestInputValidation400(t *testing.T) {
	s := start(t, build(t, policyHalfUp))
	cases := map[string]struct {
		body string
		want []string
	}{
		"ausente":      {`{"a":1,"b":1,"n":5,"canal":"app"}`, []string{"pa"}},
		"extra":        {`{"a":1,"b":1,"pa":1,"n":5,"canal":"app","extra":1}`, []string{"extra"}},
		"tipo":         {`{"a":"x","b":1,"pa":1,"n":5,"canal":"app"}`, []string{"a"}},
		"int com frac": {`{"a":1,"b":1,"pa":1,"n":5.5,"canal":"app"}`, []string{"n"}},
		"max":          {`{"a":1,"b":1,"pa":999999,"n":5,"canal":"app"}`, []string{"pa"}},
		"enum":         {`{"a":1,"b":1,"pa":1,"n":5,"canal":"site"}`, []string{"canal"}},
		"vários":       {`{"n":500,"canal":"site","zzz":1}`, []string{"a", "b", "pa", "n", "canal", "zzz"}},
	}
	for name, c := range cases {
		r := s.decide(t, c.body)
		if r.Status != 400 || r.Body.Error == nil {
			t.Errorf("%s: status %d: %s", name, r.Status, r.Raw)
			continue
		}
		got := map[string]bool{}
		for _, v := range r.Body.Error.Violations {
			got[v.Field] = true
		}
		for _, w := range c.want {
			if !got[w] {
				t.Errorf("%s: violação de %q ausente: %s", name, w, r.Raw)
			}
		}
	}
	if r := s.decide(t, `[1]`); r.Status != 400 {
		t.Errorf("corpo não-objeto: %d", r.Status)
	}
	if r := s.decide(t, `{`); r.Status != 400 {
		t.Errorf("JSON inválido: %d", r.Status)
	}
}

func TestUnresolvedAndEvaluationError422(t *testing.T) {
	s := start(t, build(t, policyError))
	r := s.decide(t, `{"a":-1,"b":1}`)
	if r.Status != 422 || r.Body.Error == nil || r.Body.Error.Code != "unresolved" {
		t.Fatalf("esperava 422 unresolved: %d %s", r.Status, r.Raw)
	}
	if len(r.Body.Error.Unresolved) != 2 || len(r.Body.Trace) == 0 {
		t.Errorf("lista de não resolvidos e trace: %s", r.Raw)
	}
	r = s.decide(t, `{"a":1,"b":0}`)
	if r.Status != 422 || r.Body.Error == nil || r.Body.Error.Code != "evaluation_error" || r.Body.Error.Node != "q" {
		t.Fatalf("esperava evaluation_error no nó q: %d %s", r.Status, r.Raw)
	}
	if len(r.Body.Trace) != 1 || r.Body.Trace[0]["id"] != "t" {
		t.Errorf("trace até o ponto da falha: %s", r.Raw)
	}
	// tudo resolvido
	if r = s.decide(t, `{"a":1,"b":2}`); r.Status != 200 {
		t.Errorf("esperava 200: %s", r.Raw)
	}
}

func TestDivisionByZeroEvaluationError(t *testing.T) {
	s := start(t, build(t, policyHalfUp))
	r := s.decide(t, `{"a":1,"b":0,"pa":1,"n":99,"canal":"app"}`)
	if r.Status != 422 || r.Body.Error.Code != "evaluation_error" || r.Body.Error.Node != "divisao" {
		t.Errorf("%d %s", r.Status, r.Raw)
	}
}

func TestOperationalEndpoints(t *testing.T) {
	b := build(t, policyHalfUp)
	s := start(t, b)
	resp, err := http.Get(s.url + "/policy")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var p struct {
		Product, Version, Digest string
		Inputs, Outputs          []map[string]any
	}
	if err := json.NewDecoder(resp.Body).Decode(&p); err != nil {
		t.Fatal(err)
	}
	if p.Product != "e2e-a" || p.Digest != b.prog.Digest || len(p.Inputs) != 6 || len(p.Outputs) != 10 {
		t.Errorf("/policy: %+v", p)
	}
	if r, _ := http.Get(s.url + "/healthz"); r.StatusCode != 200 {
		t.Error("healthz")
	}
}

// ---- 8.2: propriedade — interpretador e binário devolvem respostas idênticas ----

func randDec(r *rand.Rand, scale int, lo, hi int) json.Number {
	v := lo + r.Intn(hi-lo+1)
	if scale == 0 {
		return json.Number(fmt.Sprint(v))
	}
	frac := r.Intn(pow10(scale))
	return json.Number(fmt.Sprintf("%d.%0*d", v, scale, frac))
}

func pow10(n int) int {
	p := 1
	for i := 0; i < n; i++ {
		p *= 10
	}
	return p
}

func TestPropertyInterpreterEqualsBinary(t *testing.T) {
	for _, src := range []string{policyHalfUp, policyHalfEven, policyError} {
		b := build(t, src)
		rng := rand.New(rand.NewSource(42))
		suite := &testfile.Suite{}
		for i := 0; i < 1500; i++ {
			in := map[string]any{}
			for _, f := range b.prog.Inputs {
				if i%97 == 0 && rng.Intn(3) == 0 {
					continue // alguns inputs inválidos/ausentes também devem concordar
				}
				switch f.Type.Kind {
				case ir.Decimal:
					in[f.Name] = randDec(rng, rng.Intn(5), -5, 120)
				case ir.Int:
					in[f.Name] = randDec(rng, 0, 0, 100)
				case ir.Enum:
					in[f.Name] = f.Type.Values[rng.Intn(len(f.Type.Values))]
				case ir.Bool:
					in[f.Name] = rng.Intn(2) == 0
				}
			}
			suite.Cases = append(suite.Cases, testfile.Case{Name: fmt.Sprint("c", i), Input: in})
		}
		bin, err := runner.RunHarness(b.ws.HarnessBin, suite)
		if err != nil {
			t.Fatal(err)
		}
		interp := runner.RunInterpreter(b.prog, suite)
		diff := 0
		statuses := map[int]int{}
		for i := range bin {
			statuses[bin[i].Status]++
			ba, _ := json.Marshal(bin[i])
			ia, _ := json.Marshal(interp[i])
			if !bytes.Equal(ba, ia) {
				diff++
				if diff <= 3 {
					t.Errorf("%s caso %d diverge\n  binário: %s\n  interp:  %s", b.prog.Product, i, ba, ia)
				}
			}
		}
		t.Logf("%s: %d casos, %d divergências, status %v", b.prog.Product, len(bin), diff, statuses)
	}
}

var _ = runtime.Fmt
