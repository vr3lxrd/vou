package testfile

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"vou/internal/ir"
)

func prog() *ir.Program {
	d := "0.18"
	return &ir.Program{
		Product: "credito-pessoal", Version: "2026.10.2",
		Inputs: []ir.Field{
			{NS: "input", Name: "score", Type: ir.Type{Kind: ir.Decimal}, Required: true},
			{NS: "input", Name: "pa", Type: ir.Type{Kind: ir.Decimal}, Required: true},
		},
		Outputs: []ir.Field{
			{NS: "output", Name: "taxa", Type: ir.Type{Kind: ir.Decimal}, Default: &d},
			{NS: "output", Name: "prazo", Type: ir.Type{Kind: ir.Int}, Default: &d},
		},
	}
}

func touch(t *testing.T, dir, name, content string) string {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func TestLocate(t *testing.T) {
	dir := t.TempDir()
	pol := touch(t, dir, "policy.json", "{}")

	if _, err := Locate(pol, ""); err == nil || !strings.Contains(err.Error(), "obrigatório") || !strings.Contains(err.Error(), "policy.tests.yaml") {
		t.Errorf("ausente: %v", err)
	}
	j := touch(t, dir, "policy.tests.json", "{}")
	if got, err := Locate(pol, ""); err != nil || got != j {
		t.Errorf("convenção: %v %v", got, err)
	}
	touch(t, dir, "policy.tests.yaml", "{}")
	if _, err := Locate(pol, ""); err == nil || !strings.Contains(err.Error(), "ambíguo") {
		t.Errorf("ambíguo: %v", err)
	}
	other := touch(t, dir, "regressao.yaml", "{}")
	if got, err := Locate(pol, other); err != nil || got != other {
		t.Errorf("explícito: %v %v", got, err)
	}
	if _, err := Locate(pol, filepath.Join(dir, "nada.yaml")); err == nil {
		t.Error("explícito inexistente deveria falhar")
	}
}

func load(t *testing.T, content string) (*Suite, string) {
	t.Helper()
	p := touch(t, t.TempDir(), "x.tests.yaml", content)
	s, ds := Load(p, prog())
	return s, ds.String()
}

const header = "policy: {product: credito-pessoal, version: 2026.10.2}\n"

func TestValidFile(t *testing.T) {
	s, ds := load(t, header+`cases:
  - name: ok
    input: {score: 0.7, pa: 10000}
    expect: {output: {taxa: 0.12}}
  - name: erro
    input: {score: 0.7, pa: 10000}
    expect: {error: unresolved}
`)
	if s == nil || len(s.Cases) != 2 {
		t.Fatalf("esperava 2 casos: %s", ds)
	}
}

func TestInvalidFiles(t *testing.T) {
	cases := map[string]struct{ body, want string }{
		"sem casos":          {header + "cases: []\n", "cases"},
		"output e erro":      {header + "cases:\n  - name: a\n    input: {score: 1, pa: 1}\n    expect: {output: {taxa: 1}, error: unresolved}\n", "alternativas"},
		"nomes repetidos":    {header + "cases:\n  - {name: score alto, input: {score: 1, pa: 1}, expect: {output: {taxa: 1}}}\n  - {name: score alto, input: {score: 1, pa: 1}, expect: {output: {taxa: 1}}}\n", "score alto"},
		"campo estranho":     {header + "cases:\n  - {name: a, input: {score: 1, pa: 1}, expect: {output: {taxa: 1}}, extra: 1}\n", "extra"},
		"versão diverge":     {"policy: {product: credito-pessoal, version: 2026.10.1}\ncases:\n  - {name: a, input: {score: 1, pa: 1}, expect: {output: {taxa: 1}}}\n", "2026.10.1"},
		"output inexistente": {header + "cases:\n  - {name: a, input: {score: 1, pa: 1}, expect: {output: {juros: 0.1}}}\n", "juros"},
		"tipo do output":     {header + "cases:\n  - {name: a, input: {score: 1, pa: 1}, expect: {output: {taxa: alta}}}\n", "taxa"},
		"input inválido":     {header + "cases:\n  - {name: a, input: {score: 1}, expect: {output: {taxa: 1}}}\n", "pa"},
		"input extra":        {header + "cases:\n  - {name: a, input: {score: 1, pa: 1, z: 1}, expect: {output: {taxa: 1}}}\n", "z"},
	}
	for name, c := range cases {
		s, ds := load(t, c.body)
		if s != nil {
			t.Errorf("%s: esperava rejeição", name)
			continue
		}
		if !strings.Contains(ds, c.want) {
			t.Errorf("%s: diagnóstico sem %q:\n%s", name, c.want, ds)
		}
	}
}

func TestVersionMismatchShowsBoth(t *testing.T) {
	_, ds := load(t, "policy: {product: credito-pessoal, version: 2026.10.1}\ncases:\n  - {name: a, input: {score: 1, pa: 1}, expect: {output: {taxa: 1}}}\n")
	if !strings.Contains(ds, "2026.10.1") || !strings.Contains(ds, "2026.10.2") {
		t.Errorf("deveria mostrar as duas versões: %s", ds)
	}
}
