package runner

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"vou/internal/compile"
	"vou/internal/testfile"
)

const policyYAML = `apiVersion: vou/v1
kind: Policy
metadata: {product: p, version: "1"}
rounding: half_up
on_unresolved: default
inputs:
  score: {type: decimal}
outputs:
  taxa: {type: decimal, scale: 2, default: 0.18}
flow:
  - id: r
    type: rule
    when: input.score > 0.6
    then: {output.taxa: 0.12}
`

// fakeHarness cria um "binário" que devolve sempre a saída dada.
func fakeHarness(t *testing.T, taxa string) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "harness.sh")
	script := "#!/bin/sh\ncat >/dev/null\necho '[{\"name\":\"alto\",\"status\":200,\"body\":{\"output\":{\"taxa\":" + taxa + "},\"trace\":[{\"id\":\"r\",\"type\":\"rule\",\"outcome\":\"then\",\"assignments\":{\"output.taxa\":0.12}}],\"policy\":{\"product\":\"p\",\"version\":\"1\",\"digest\":\"DIGEST\"}}}]'\n"
	if err := os.WriteFile(p, []byte(script), 0o755); err != nil {
		t.Fatal(err)
	}
	return p
}

func setup(t *testing.T, expectTaxa string) (*compile.Result, *testfile.Suite) {
	t.Helper()
	dir := t.TempDir()
	pp := filepath.Join(dir, "policy.yaml")
	os.WriteFile(pp, []byte(policyYAML), 0o644)
	tp := filepath.Join(dir, "policy.tests.yaml")
	os.WriteFile(tp, []byte("policy: {product: p, version: \"1\"}\ncases:\n  - name: alto\n    input: {score: 0.7}\n    expect: {output: {taxa: "+expectTaxa+"}}\n"), 0o644)
	res := compile.Check(pp)
	if res.Prog == nil {
		t.Fatal(res.Diags)
	}
	suite, ds := testfile.Load(tp, res.Prog)
	if suite == nil {
		t.Fatal(ds)
	}
	return res, suite
}

func TestPolicyTestFailureIsNotInternalDivergence(t *testing.T) {
	res, suite := setup(t, "0.18") // o teste espera errado; binário e interpretador concordam em 0.12
	h := fakeHarness(t, "0.12")
	// o digest da fake difere do real: ajusta para que a comparação completa seja igual
	script, _ := os.ReadFile(h)
	os.WriteFile(h, []byte(strings.ReplaceAll(string(script), "DIGEST", res.Prog.Digest)), 0o755)

	rep, err := RunTests(res.Prog, suite, h)
	if err != nil {
		t.Fatal(err)
	}
	if rep.Failed != 1 || len(rep.Divergences) != 0 {
		t.Fatalf("esperava 1 falha de política e nenhuma divergência: %+v", rep)
	}
	out := rep.String()
	for _, w := range []string{`"alto"`, "esperado", "0.18", "obtido", "0.12", "trace", "0 passed, 1 failed"} {
		if !strings.Contains(out, w) {
			t.Errorf("relatório sem %q:\n%s", w, out)
		}
	}
}

func TestInternalDivergence(t *testing.T) {
	res, suite := setup(t, "0.12")
	h := fakeHarness(t, "0.13") // o "binário" erra: interpretador diz 0.12
	script, _ := os.ReadFile(h)
	os.WriteFile(h, []byte(strings.ReplaceAll(string(script), "DIGEST", res.Prog.Digest)), 0o755)

	rep, err := RunTests(res.Prog, suite, h)
	if err != nil {
		t.Fatal(err)
	}
	if len(rep.Divergences) != 1 || rep.OK() {
		t.Fatalf("esperava divergência interna: %+v", rep)
	}
	if !strings.Contains(rep.String(), "DIVERGÊNCIA INTERNA") {
		t.Errorf("relatório: %s", rep)
	}
}

func TestDecimalComparedByValue(t *testing.T) {
	res, suite := setup(t, "0.1200") // 0.12 == 0.1200
	h := fakeHarness(t, "0.12")
	script, _ := os.ReadFile(h)
	os.WriteFile(h, []byte(strings.ReplaceAll(string(script), "DIGEST", res.Prog.Digest)), 0o755)
	rep, err := RunTests(res.Prog, suite, h)
	if err != nil || rep.Passed != 1 {
		t.Fatalf("%v %+v", err, rep)
	}
}
