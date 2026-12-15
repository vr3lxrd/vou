package runtime

import (
	"encoding/json"
	"testing"
)

func TestDecimalExact(t *testing.T) {
	m := NewMath("half_up")
	if got := Fmt(m.Add(MustDec("0.1"), MustDec("0.2"))); got != "0.3" {
		t.Errorf("0.1+0.2 = %s", got)
	}
	if got := Fmt(m.Mul(MustDec("0.50"), MustDec("2"))); got != "1" {
		t.Errorf("0.50*2 = %s", got)
	}
}

func TestQuantizeModes(t *testing.T) {
	cases := []struct{ mode, in, want string }{
		{"half_up", "10.125", "10.13"}, {"half_even", "10.125", "10.12"}, {"down", "3.789", "3.78"},
		{"half_up", "-10.125", "-10.13"}, {"down", "-3.789", "-3.78"}, {"half_even", "10.135", "10.14"},
		{"half_up", "0.12", "0.12"},
	}
	for _, c := range cases {
		m := NewMath("half_up")
		got := FmtScale(m.Quantize(MustDec(c.in), 2, c.mode), 2)
		if got != c.want {
			t.Errorf("%s %s = %s, esperado %s", c.mode, c.in, got, c.want)
		}
	}
	m := NewMath("half_up")
	if got := FmtScale(m.Quantize(MustDec("0.12"), 4, ""), 4); got != "0.1200" {
		t.Errorf("zeros à direita: %s", got)
	}
	if got := FmtScale(m.Quantize(MustDec("-0.001"), 2, "down"), 2); got != "0.00" {
		t.Errorf("zero negativo: %s", got)
	}
}

func TestRoundIntermediate(t *testing.T) {
	m := NewMath("half_up")
	p := m.Round(m.Div(MustDec("1000"), MustDec("12")), MustDec("2"), "")
	if Fmt(p) != "83.33" || Fmt(m.Mul(p, MustDec("12"))) != "999.96" {
		t.Errorf("parcela %s", Fmt(p))
	}
	if m.Err != nil {
		t.Fatal(m.Err)
	}
}

func TestDivision(t *testing.T) {
	m := NewMath("half_up")
	if got := Fmt(m.Div(MustDec("1"), MustDec("3"))); got != "0.3333333333333333333333333333333333" {
		t.Errorf("1/3 = %s", got)
	}
	if got := Fmt(m.Div(MustDec("10"), MustDec("4"))); got != "2.5" {
		t.Errorf("10/4 = %s", got)
	}
	m.Div(MustDec("1"), MustDec("0"))
	if m.Err == nil {
		t.Error("divisão por zero deveria falhar")
	}
}

func TestCoerce(t *testing.T) {
	min, max := "0", "10"
	specs := []FieldSpec{
		{Name: "a", Type: "decimal", Required: true, Min: &min, Max: &max},
		{Name: "n", Type: "int", Required: true},
		{Name: "c", Type: "enum", Values: []string{"x", "y"}, Required: true},
		{Name: "f", Type: "bool", Required: false, Default: sp("true")},
	}
	vals, vs := Coerce(specs, map[string]any{"a": json.Number("0.1"), "n": json.Number("5"), "c": "x"})
	if len(vs) != 0 || vals["f"] != true {
		t.Fatalf("%v %v", vs, vals)
	}
	_, vs = Coerce(specs, map[string]any{"a": json.Number("11"), "n": json.Number("5.5"), "c": "z", "q": true})
	if len(vs) != 4 {
		t.Errorf("esperava 4 violações (q, a, n, c): %v", vs)
	}
}

func sp(s string) *string { return &s }
