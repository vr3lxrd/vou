package expr

import (
	"fmt"
	"strings"
	"testing"

	"vou/internal/ir"
)

type testScope map[string]ir.Type

func (s testScope) Lookup(ns, name string) (ir.Type, error) {
	if t, ok := s[ns+"."+name]; ok {
		return t, nil
	}
	return ir.Type{}, fmt.Errorf("nome não declarado: %s.%s", ns, name)
}

var scope = testScope{
	"input.score": {Kind: ir.Decimal},
	"input.pa":    {Kind: ir.Decimal},
	"input.n":     {Kind: ir.Int},
	"input.canal": {Kind: ir.Enum, Values: []string{"app", "loja"}},
	"input.s":     {Kind: ir.String},
	"input.flag":  {Kind: ir.Bool},
	"output.taxa": {Kind: ir.Decimal},
}

func TestCompileOK(t *testing.T) {
	for _, src := range []string{
		"input.score > 0.6 || input.pa < 12000",
		"min(output.taxa, 0.25)",
		"round(input.pa / 12, 2)",
		"round(input.pa / 12, 2, \"down\")",
		"input.canal in [\"app\"]",
		"input.n in [1, -2, 3]",
		"input.flag ? 1 : 2.5",
		"-input.score + 1",
		"input.score * -0.5",
		"abs(input.pa - 10)",
		"!input.flag && input.s == \"x\"",
	} {
		if _, err := Compile(src, scope, "half_up"); err != nil {
			t.Errorf("%q: %v", src, err)
		}
	}
}

func TestLiteralPrecisionPreserved(t *testing.T) {
	e, err := Compile("0.1234567890123456789012345", scope, "half_up")
	if err != nil {
		t.Fatal(err)
	}
	if got := e.(*ir.Lit).Text; got != "0.1234567890123456789012345" {
		t.Errorf("literal perdeu precisão: %s", got)
	}
	e, err = Compile("-0.50", scope, "half_up")
	if err != nil {
		t.Fatal(err)
	}
	if l, ok := litOf(e); !ok || l.Text != "-0.50" {
		t.Errorf("literal negativo: %#v", e)
	}
}

func TestCompileErrors(t *testing.T) {
	cases := map[string]string{
		"input.lista.exists(x, x > 1)": "não suportada",
		"input.renda > 1":              "não declarado",
		"input.score + \"a\"":          "incompatíveis",
		"input.canal == \"site\"":      "inválido",
		"input.score":                  "",
		"foo.bar":                      "namespace",
		"input.n % 2":                  "%",
		"input.pa +":                   "sintaxe",
		"size(input.s)":                "função",
		"input.canal in [\"site\"]":    "inválido",
		"round(input.pa, 2, \"ceil\")": "modo inválido",
		"input.flag ? 1 : \"a\"":       "ternário",
		"input.score > 0.6 ? 1 : 2":    "",
		"[1,2]":                        "lista",
		"input.n in input.n":           "lista literal",
		"1u":                           "uint",
		"input":                        "sem campo",
		"input.s.size()":               "método",
	}
	for src, want := range cases {
		_, err := Compile(src, scope, "half_up")
		if want == "" {
			if err != nil {
				t.Errorf("%q: erro inesperado %v", src, err)
			}
			continue
		}
		if err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%q: esperava erro com %q, veio %v", src, want, err)
		}
	}
}
