package e2e

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"

	"vou/internal/api"
	"vou/internal/compile"
	"vou/internal/codegen"
	"vou/internal/runner"
	"vou/internal/testfile"
	"vou/internal/version"
	"vou/runtime"
)

var (
	wasmOnce sync.Once
	wasmPath string
	wasmExec string
	wasmErr  error
)

// buildWasm compila vou.wasm uma única vez para os testes de paridade.
func buildWasm(t *testing.T) (string, string) {
	t.Helper()
	if _, err := exec.LookPath("node"); err != nil {
		t.Skip("node não encontrado")
	}
	wasmOnce.Do(func() {
		dir, err := os.MkdirTemp("", "vou-wasm-")
		if err != nil {
			wasmErr = err
			return
		}
		wasmPath = filepath.Join(dir, "vou.wasm")
		cmd := exec.Command("go", "build", "-o", wasmPath, "../../cmd/vou-wasm")
		cmd.Env = append(os.Environ(), "GOOS=js", "GOARCH=wasm")
		if out, err := cmd.CombinedOutput(); err != nil {
			wasmErr = fmt.Errorf("%v\n%s", err, out)
			return
		}
		root, _ := exec.Command("go", "env", "GOROOT").Output()
		wasmExec = filepath.Join(strings.TrimSpace(string(root)), "lib", "wasm", "wasm_exec.js")
	})
	if wasmErr != nil {
		t.Fatal(wasmErr)
	}
	return wasmPath, wasmExec
}

type call struct {
	Fn   string   `json:"fn"`
	Args []string `json:"args"`
}

func runWasm(t *testing.T, calls []call) []json.RawMessage {
	t.Helper()
	wasm, exe := buildWasm(t)
	req := filepath.Join(t.TempDir(), "req.json")
	b, _ := json.Marshal(calls)
	os.WriteFile(req, b, 0o644)
	out, err := exec.Command("node", "testdata/wasmrun.js", exe, wasm, req).Output()
	if err != nil {
		t.Fatalf("node falhou: %v %s", err, out)
	}
	var raw []string
	if err := json.Unmarshal(out, &raw); err != nil {
		t.Fatalf("saída inválida: %v\n%s", err, out)
	}
	res := make([]json.RawMessage, len(raw))
	for i, r := range raw {
		res[i] = json.RawMessage(r)
	}
	return res
}

func norm(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	json.Compact(&out, b)
	return out.String()
}

func read(t *testing.T, p string) string {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func format(p string) string {
	if strings.HasSuffix(p, ".json") {
		return "json"
	}
	return "yaml"
}

var examples = [][2]string{
	{"../../examples/credito-pessoal/policy.json", "../../examples/credito-pessoal/policy.tests.json"},
	{"../../examples/bench-pricing.yaml", "../../examples/bench-pricing.tests.yaml"},
}

func TestWasmVersionMatchesCLI(t *testing.T) {
	res := runWasm(t, []call{{Fn: "version"}})
	var v string
	if err := json.Unmarshal(res[0], &v); err != nil {
		// version devolve texto puro, não JSON
		v = strings.Trim(string(res[0]), `"`)
	}
	if v != version.Version {
		t.Errorf("wasm %q, CLI %q", v, version.Version)
	}
}

// diagKeys reduz os diagnósticos a (severity, code, path) ordenados.
func diagKeys(ds []api.Diagnostic) []string {
	var out []string
	for _, d := range ds {
		out = append(out, d.Severity+"|"+d.Code+"|"+d.Path)
	}
	sort.Strings(out)
	return out
}

func TestWasmCheckParity(t *testing.T) {
	type src struct{ name, text, format string }
	var srcs []src
	for _, ex := range examples {
		srcs = append(srcs, src{ex[0], read(t, ex[0]), format(ex[0])})
	}
	srcs = append(srcs,
		src{"erros", "apiVersion: vou/v1\nkind: Policy\nmetadata: {product: p, version: \"1\"}\nrounding: half_up\ninputs:\n  a: {type: enum}\n  b: {type: int, required: false}\noutputs:\n  t: {type: decimal, default: 1}\non_unresolved: default\nflow:\n  - id: x\n    type: expression\n    set: {output.t: input.zzz}\n", "yaml"},
		src{"tipos", badType, "yaml"},
		src{"tabela", badTable, "yaml"},
	)
	var calls []call
	for _, s := range srcs {
		calls = append(calls, call{Fn: "check", Args: []string{s.text, s.format}})
	}
	got := runWasm(t, calls)
	for i, s := range srcs {
		want := api.Check(s.text, s.format)
		// a "CLI" aqui é compile.Check sobre o mesmo texto: mesmos pacotes, executados nativamente
		var w api.CheckResult
		if err := json.Unmarshal(got[i], &w); err != nil {
			t.Fatal(err)
		}
		a, b := diagKeys(want.Diagnostics), diagKeys(w.Diagnostics)
		if strings.Join(a, "\n") != strings.Join(b, "\n") {
			t.Errorf("%s: diagnósticos diferem\n nativo: %v\n wasm:   %v", s.name, a, b)
		}
		if strings.Contains(s.name, "erros") && len(b) < 2 {
			t.Errorf("%s: esperava vários diagnósticos, veio %v", s.name, b)
		}
	}
}

func TestWasmDecideParityWithBinary(t *testing.T) {
	for _, ex := range examples {
		policy := read(t, ex[0])
		res := compile.Check(ex[0])
		if res.Prog == nil {
			t.Fatal(res.Diags)
		}
		suite, ds := testfile.Load(ex[1], res.Prog)
		if suite == nil {
			t.Fatal(ds)
		}
		// binário real, sobre HTTP
		files, _ := codegen.Generate(res.Prog)
		dir := t.TempDir()
		runner.Materialize(dir, files)
		ws, err := runner.Build(dir)
		if err != nil {
			t.Fatal(err)
		}
		b := &built1{prog: res.Prog, ws: ws}
		s := start(t, b)

		inputs := []string{}
		for _, c := range suite.Cases {
			ib, _ := json.Marshal(c.Input)
			inputs = append(inputs, string(ib))
		}
		inputs = append(inputs, `{}`, `{"zzz":1}`) // 400
		var calls []call
		for _, in := range inputs {
			calls = append(calls, call{Fn: "decide", Args: []string{policy, format(ex[0]), in}})
		}
		got := runWasm(t, calls)
		for i, in := range inputs {
			bin := s.decide(t, in)
			var w api.DecideResult
			wd := json.NewDecoder(bytes.NewReader(got[i]))
			wd.UseNumber()
			if err := wd.Decode(&w); err != nil {
				t.Fatal(err)
			}
			if w.Status != bin.Status {
				t.Errorf("%s %s: status wasm %d, binário %d", ex[0], in, w.Status, bin.Status)
			}
			var binResp runtime.Response
			dec := json.NewDecoder(strings.NewReader(bin.Raw))
			dec.UseNumber()
			dec.Decode(&binResp)
			if norm(t, w.Output) != norm(t, binResp.Output) || norm(t, w.Trace) != norm(t, binResp.Trace) ||
				norm(t, w.Error) != norm(t, binResp.Error) || norm(t, w.Policy) != norm(t, binResp.Policy) {
				t.Errorf("%s %s: resposta difere\n wasm:    %s\n binário: %s", ex[0], in, got[i], bin.Raw)
			}
		}
	}
}

func TestWasmDecideInvalidPolicy(t *testing.T) {
	bad := badType
	res := runWasm(t, []call{{Fn: "decide", Args: []string{bad, "yaml", `{"score":1,"pa":1,"canal":"app"}`}}})
	var w api.DecideResult
	json.Unmarshal(res[0], &w)
	if w.Executed || len(w.Diagnostics) == 0 || w.Status != 0 {
		t.Errorf("não deveria executar: %s", res[0])
	}
}

func TestWasmRunTestsParityWithCLI(t *testing.T) {
	for _, ex := range examples {
		res := compile.Check(ex[0])
		suite, _ := testfile.Load(ex[1], res.Prog)
		files, _ := codegen.Generate(res.Prog)
		dir := t.TempDir()
		runner.Materialize(dir, files)
		ws, err := runner.Build(dir)
		if err != nil {
			t.Fatal(err)
		}
		rep, err := runner.RunTests(res.Prog, suite, ws.HarnessBin) // o que `vou test` executa
		if err != nil {
			t.Fatal(err)
		}
		out := runWasm(t, []call{{Fn: "runTests", Args: []string{read(t, ex[0]), format(ex[0]), read(t, ex[1]), format(ex[1])}}})
		var w api.TestsResult
		if err := json.Unmarshal(out[0], &w); err != nil {
			t.Fatal(err)
		}
		if !w.Executed || w.Passed != rep.Passed || w.Failed != rep.Failed {
			t.Errorf("%s: wasm %d/%d, CLI %d/%d: %s", ex[0], w.Passed, w.Failed, rep.Passed, rep.Failed, out[0])
		}
	}
}

func TestWasmRunTestsFailingCase(t *testing.T) {
	policy := read(t, examples[0][0])
	tests := `{"policy":{"product":"credito-pessoal","version":"2026.10.1"},"cases":[{"name":"errado","input":{"score":0.9,"pa":10000,"canal":"app","valor":1000},"expect":{"output":{"taxa":0.5}}}]}`
	out := runWasm(t, []call{{Fn: "runTests", Args: []string{policy, "json", tests, "json"}}})
	var w api.TestsResult
	json.Unmarshal(out[0], &w)
	if w.Failed != 1 || w.Cases[0].Passed || len(w.Cases[0].Trace) == 0 || norm(t, w.Cases[0].Expected) != `{"output":{"taxa":0.5}}` {
		t.Errorf("%s", out[0])
	}
}

const polHead = `apiVersion: vou/v1
kind: Policy
metadata: {product: p, version: "1"}
rounding: half_up
on_unresolved: default
inputs:
  score: {type: decimal}
  pa: {type: decimal}
  canal: {type: enum, values: [app, loja]}
outputs:
  taxa: {type: decimal, default: 0.18}
flow:
`

const badType = polHead + `  - id: n
    type: expression
    set: {output.taxa: '"alta"'}
`

const badTable = polHead + `  - id: t
    type: decision_table
    hit_policy: unique
    inputs: [input.score]
    outputs: [output.taxa]
    rules:
      - ["> 1", 0.1]
      - ["> 2", 0.2]
`
