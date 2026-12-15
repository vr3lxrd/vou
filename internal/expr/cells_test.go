package expr

import (
	"testing"

	"vou/internal/ir"
)

var decT = ir.Type{Kind: ir.Decimal}

func ivs(t *testing.T, cell string) []ir.Interval {
	t.Helper()
	c, err := ParseCell(cell, decT)
	if err != nil {
		t.Fatalf("%q: %v", cell, err)
	}
	return c.Ivs
}

func TestCellForms(t *testing.T) {
	if c, _ := ParseCell("-", decT); !c.Any {
		t.Error("- deveria ser qualquer valor")
	}
	cases := []struct {
		cell string
		n    int
	}{{"> 0.6", 1}, {">= 1", 1}, {"< 3", 1}, {"<= 3", 1}, {"0.12", 1}, {"== 4", 1},
		{"[1, 2]", 1}, {"[1, 2)", 1}, {"(1, 2]", 1}, {"(1, 2)", 1}, {"in [1, 2, 3]", 3}, {"!= 5", 2}}
	for _, c := range cases {
		if got := len(ivs(t, c.cell)); got != c.n {
			t.Errorf("%q: %d intervalos, esperado %d", c.cell, got, c.n)
		}
	}
	// pontos adjacentes e sobrepostos são fundidos
	if got := len(ivs(t, "in [1, 1, 2]")); got != 2 {
		t.Errorf("in com repetido: %d", got)
	}
	if got := len(ivs(t, "[1, 2]")); got != 1 {
		t.Error("intervalo")
	}
}

func TestCellErrors(t *testing.T) {
	for _, cell := range []string{"abc", "> x", "[3, 1]", "(1, 1)", "in []", "in [1,,2]"} {
		if _, err := ParseCell(cell, decT); err == nil {
			t.Errorf("%q deveria falhar", cell)
		}
	}
	en := ir.Type{Kind: ir.Enum, Values: []string{"app", "loja"}}
	if _, err := ParseCell("site", en); err == nil {
		t.Error("enum fora de values")
	}
	if c, err := ParseCell("!= app", en); err != nil || len(c.Strs) != 1 || c.Strs[0] != "loja" {
		t.Errorf("!= enum: %v %v", c, err)
	}
	if _, err := ParseCell("> app", en); err == nil {
		t.Error("operador > em enum")
	}
}

func TestIntervalAlgebra(t *testing.T) {
	p := func(a, b string) bool {
		return IntervalsIntersect(ivs(t, a), ivs(t, b))
	}
	s := func(a, b string) bool {
		return IntervalsSubset(ivs(t, a), ivs(t, b))
	}
	if !p("> 0.6", "> 0.8") || p("< 1", "> 2") || p("< 1", ">= 1") || !p("<= 1", ">= 1") || p("(1, 2)", "[2, 3]") {
		t.Error("interseção")
	}
	if !s("> 0.8", "> 0.6") || s("> 0.6", "> 0.8") || !s("[1, 2]", "[0, 5)") || s("[1, 5]", "[0, 5)") || !s("in [1, 2]", "[1, 2]") {
		t.Error("subconjunto")
	}
	if !s("(0, 1)", "[0, 1]") || s("[0, 1]", "(0, 1)") {
		t.Error("abertos")
	}
}
