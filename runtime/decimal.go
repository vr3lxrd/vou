// Package runtime é compartilhado pelo compilador (interpretador do IR) e
// pelo código gerado. Aqui ficam a aritmética decimal, o trace, a validação de
// input e o servidor HTTP.
package runtime

import (
	"fmt"

	"github.com/cockroachdb/apd/v3"
)

// Dec é o tipo numérico único do vou (int e decimal).
type Dec = apd.Decimal

// Precision é o número de dígitos significativos do cálculo (decimal128).
const Precision = 34

// RoundModes são os modos de arredondamento aceitos em políticas.
var RoundModes = []string{"half_up", "half_even", "down"}

// Rounder converte o nome do modo no arredondador do apd.
func Rounder(mode string) (apd.Rounder, bool) {
	switch mode {
	case "half_up":
		return apd.RoundHalfUp, true
	case "half_even":
		return apd.RoundHalfEven, true
	case "down":
		return apd.RoundDown, true
	}
	return "", false
}

// Math executa a aritmética decimal de uma decisão. O primeiro erro de
// avaliação (ex.: divisão por zero) fica em Err e as operações seguintes
// devolvem zero; quem chama confere Err depois de cada nó.
type Math struct {
	ctx  apd.Context
	mode string
	Err  error
}

// NewMath cria o contexto decimal128 com o modo de arredondamento da política.
func NewMath(mode string) *Math {
	r, ok := Rounder(mode)
	if !ok {
		panic("modo de arredondamento inválido: " + mode)
	}
	return &Math{
		ctx: apd.Context{
			Precision:   Precision,
			MaxExponent: apd.MaxExponent,
			MinExponent: apd.MinExponent,
			Traps:       apd.DefaultTraps,
			Rounding:    r,
		},
		mode: mode,
	}
}

// ParseDec converte texto em decimal exato.
func ParseDec(s string) (Dec, error) {
	d, _, err := apd.NewFromString(s)
	if err != nil {
		return Dec{}, fmt.Errorf("número inválido %q", s)
	}
	if d.Form != apd.Finite {
		return Dec{}, fmt.Errorf("número deve ser finito: %q", s)
	}
	return *d, nil
}

// MustDec é usado pelo código gerado para constantes.
func MustDec(s string) Dec {
	d, err := ParseDec(s)
	if err != nil {
		panic(err)
	}
	return d
}

func (m *Math) fail(err error) {
	if m.Err == nil {
		m.Err = err
	}
}

func (m *Math) Add(a, b Dec) Dec {
	var r Dec
	if _, err := m.ctx.Add(&r, &a, &b); err != nil {
		m.fail(err)
	}
	return r
}

func (m *Math) Sub(a, b Dec) Dec {
	var r Dec
	if _, err := m.ctx.Sub(&r, &a, &b); err != nil {
		m.fail(err)
	}
	return r
}

func (m *Math) Mul(a, b Dec) Dec {
	var r Dec
	if _, err := m.ctx.Mul(&r, &a, &b); err != nil {
		m.fail(err)
	}
	return r
}

func (m *Math) Div(a, b Dec) Dec {
	var r Dec
	if b.IsZero() {
		m.fail(fmt.Errorf("divisão por zero"))
		return r
	}
	if _, err := m.ctx.Quo(&r, &a, &b); err != nil {
		m.fail(err)
	}
	return r
}

func (m *Math) Neg(a Dec) Dec {
	var r Dec
	if _, err := m.ctx.Neg(&r, &a); err != nil {
		m.fail(err)
	}
	return r
}

func (m *Math) Abs(a Dec) Dec {
	var r Dec
	if _, err := m.ctx.Abs(&r, &a); err != nil {
		m.fail(err)
	}
	return r
}

// Cmp compara por valor numérico (0.12 == 0.1200).
func (m *Math) Cmp(a, b Dec) int { return a.Cmp(&b) }

func (m *Math) Min(first Dec, rest ...Dec) Dec {
	r := first
	for _, x := range rest {
		if x.Cmp(&r) < 0 {
			r = x
		}
	}
	return r
}

func (m *Math) Max(first Dec, rest ...Dec) Dec {
	r := first
	for _, x := range rest {
		if x.Cmp(&r) > 0 {
			r = x
		}
	}
	return r
}

// Round arredonda x para n casas com o modo dado (vazio = modo da política).
func (m *Math) Round(x Dec, n Dec, mode string) Dec {
	places, err := n.Int64()
	if err != nil || places < 0 || places > Precision {
		m.fail(fmt.Errorf("número de casas inválido em round: %s", n.String()))
		return Dec{}
	}
	return m.Quantize(x, int(places), mode)
}

// Quantize ajusta x para exatamente scale casas decimais.
func (m *Math) Quantize(x Dec, scale int, mode string) Dec {
	if mode == "" {
		mode = m.mode
	}
	r, ok := Rounder(mode)
	if !ok {
		m.fail(fmt.Errorf("modo de arredondamento inválido: %s", mode))
		return Dec{}
	}
	ctx := m.ctx
	ctx.Rounding = r
	var out Dec
	if _, err := ctx.Quantize(&out, &x, int32(-scale)); err != nil {
		m.fail(err)
		return Dec{}
	}
	return out
}

func InDec(m *Math, x Dec, list ...Dec) bool {
	for i := range list {
		if x.Cmp(&list[i]) == 0 {
			return true
		}
	}
	return false
}

func InStr(x string, list ...string) bool {
	for _, s := range list {
		if x == s {
			return true
		}
	}
	return false
}

func InBool(x bool, list ...bool) bool {
	for _, s := range list {
		if x == s {
			return true
		}
	}
	return false
}

// Cond implementa o ternário avaliando só o ramo escolhido.
func Cond[T any](c bool, a, b func() T) T {
	if c {
		return a()
	}
	return b()
}

func clean(d Dec) Dec {
	if d.IsZero() {
		d.Negative = false
	}
	return d
}

// Fmt escreve o decimal na forma exata, sem zeros à direita desnecessários.
func Fmt(d Dec) string {
	d = clean(d)
	var r Dec
	r.Reduce(&d)
	return r.Text('f')
}

// FmtScale escreve um decimal já quantizado com exatamente scale casas.
func FmtScale(d Dec, scale int) string {
	d = clean(d)
	return d.Text('f')
}
