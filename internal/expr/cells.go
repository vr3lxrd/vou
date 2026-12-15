package expr

import (
	"fmt"
	"regexp"
	"sort"
	"strings"

	"vou/internal/ir"
	"vou/runtime"
)

var (
	cmpCell  = regexp.MustCompile(`^(>=|<=|==|!=|>|<)\s*(.+)$`)
	inCell   = regexp.MustCompile(`^in\s*\[(.*)\]$`)
	rangeLit = regexp.MustCompile(`^([\[(])\s*([^,]+?)\s*,\s*([^,]+?)\s*([\])])$`)
)

// ParseCell interpreta a célula de condição de uma decision table para uma
// coluna de tipo col e a normaliza em conjunto de valores.
func ParseCell(text string, col ir.Type) (ir.Cell, error) {
	t := strings.TrimSpace(text)
	cell := ir.Cell{Text: t}
	if t == "-" {
		cell.Any = true
		return cell, nil
	}
	if m := inCell.FindStringSubmatch(t); m != nil {
		items, err := splitList(m[1])
		if err != nil {
			return cell, err
		}
		if len(items) == 0 {
			return cell, fmt.Errorf("lista `in []` vazia")
		}
		if col.IsNumeric() {
			for _, it := range items {
				if err := numLit(it); err != nil {
					return cell, err
				}
				cell.Ivs = append(cell.Ivs, point(it))
			}
			cell.Ivs = Normalize(cell.Ivs)
			return cell, nil
		}
		for _, it := range items {
			v, err := discrete(it, col)
			if err != nil {
				return cell, err
			}
			cell.Strs = append(cell.Strs, v)
		}
		cell.Strs = uniqSorted(cell.Strs)
		return cell, nil
	}
	if col.IsNumeric() {
		if m := rangeLit.FindStringSubmatch(t); m != nil {
			if err := numLit(m[2]); err != nil {
				return cell, err
			}
			if err := numLit(m[3]); err != nil {
				return cell, err
			}
			lo, hi := normNum(m[2]), normNum(m[3])
			a, b := runtime.MustDec(lo), runtime.MustDec(hi)
			if a.Cmp(&b) > 0 {
				return cell, fmt.Errorf("intervalo %s com limite inferior maior que o superior", t)
			}
			iv := ir.Interval{Lo: &lo, Hi: &hi, LoInc: m[1] == "[", HiInc: m[4] == "]"}
			if a.Cmp(&b) == 0 && !(iv.LoInc && iv.HiInc) {
				return cell, fmt.Errorf("intervalo %s é vazio", t)
			}
			cell.Ivs = []ir.Interval{iv}
			return cell, nil
		}
		if m := cmpCell.FindStringSubmatch(t); m != nil {
			if err := numLit(m[2]); err != nil {
				return cell, err
			}
			v := normNum(strings.TrimSpace(m[2]))
			switch m[1] {
			case ">":
				cell.Ivs = []ir.Interval{{Lo: &v}}
			case ">=":
				cell.Ivs = []ir.Interval{{Lo: &v, LoInc: true}}
			case "<":
				cell.Ivs = []ir.Interval{{Hi: &v}}
			case "<=":
				cell.Ivs = []ir.Interval{{Hi: &v, HiInc: true}}
			case "==":
				cell.Ivs = []ir.Interval{point(v)}
			case "!=":
				cell.Ivs = []ir.Interval{{Hi: &v}, {Lo: &v}}
			}
			cell.Ivs = Normalize(cell.Ivs)
			return cell, nil
		}
		if err := numLit(t); err != nil {
			return cell, fmt.Errorf("célula %q inválida para coluna numérica", t)
		}
		cell.Ivs = []ir.Interval{point(normNum(t))}
		return cell, nil
	}
	// colunas bool/string/enum
	neg := false
	body := t
	if m := cmpCell.FindStringSubmatch(t); m != nil {
		switch m[1] {
		case "==":
			body = strings.TrimSpace(m[2])
		case "!=":
			neg, body = true, strings.TrimSpace(m[2])
		default:
			return cell, fmt.Errorf("operador %s não se aplica a coluna %s", m[1], col)
		}
	}
	v, err := discrete(body, col)
	if err != nil {
		return cell, err
	}
	if !neg {
		cell.Strs = []string{v}
		return cell, nil
	}
	switch col.Kind {
	case ir.Bool:
		cell.Strs = []string{fmt.Sprint(v != "true")}
	case ir.Enum:
		for _, x := range col.Values {
			if x != v {
				cell.Strs = append(cell.Strs, x)
			}
		}
		sort.Strings(cell.Strs)
	default:
		return cell, fmt.Errorf("`!=` em coluna string não é suportado em células; use uma expressão")
	}
	return cell, nil
}

func point(v string) ir.Interval {
	v = normNum(strings.TrimSpace(v))
	return ir.Interval{Lo: &v, Hi: &v, LoInc: true, HiInc: true}
}

func numLit(s string) error {
	s = strings.TrimSpace(s)
	if !numText.MatchString(s) {
		return fmt.Errorf("esperado literal numérico, recebeu %q", s)
	}
	_, err := runtime.ParseDec(normNum(s))
	return err
}

// discrete lê um literal de coluna bool/string/enum (string pode vir entre aspas).
func discrete(s string, col ir.Type) (string, error) {
	s = strings.TrimSpace(s)
	if len(s) >= 2 && (s[0] == '"' && s[len(s)-1] == '"' || s[0] == '\'' && s[len(s)-1] == '\'') {
		s = s[1 : len(s)-1]
	}
	switch col.Kind {
	case ir.Bool:
		if s != "true" && s != "false" {
			return "", fmt.Errorf("esperado true/false, recebeu %q", s)
		}
	case ir.Enum:
		if err := InEnum(col, s); err != nil {
			return "", err
		}
	}
	return s, nil
}

// splitList separa itens por vírgula respeitando aspas.
func splitList(s string) ([]string, error) {
	var out []string
	var cur strings.Builder
	var quote rune
	for _, r := range s {
		switch {
		case quote != 0:
			cur.WriteRune(r)
			if r == quote {
				quote = 0
			}
		case r == '"' || r == '\'':
			quote = r
			cur.WriteRune(r)
		case r == ',':
			out = append(out, strings.TrimSpace(cur.String()))
			cur.Reset()
		default:
			cur.WriteRune(r)
		}
	}
	if quote != 0 {
		return nil, fmt.Errorf("aspas não fechadas na lista")
	}
	if last := strings.TrimSpace(cur.String()); last != "" || len(out) > 0 {
		out = append(out, last)
	}
	for _, it := range out {
		if it == "" {
			return nil, fmt.Errorf("item vazio na lista")
		}
	}
	return out, nil
}

func uniqSorted(in []string) []string {
	sort.Strings(in)
	out := in[:0]
	for i, s := range in {
		if i == 0 || s != in[i-1] {
			out = append(out, s)
		}
	}
	return out
}

// ---- álgebra de intervalos ----

func dec(p *string) *runtime.Dec {
	if p == nil {
		return nil
	}
	d := runtime.MustDec(*p)
	return &d
}

// cmpLo compara limites inferiores (nil = -inf; aberto fica depois do fechado).
func cmpLo(a, b ir.Interval) int {
	da, db := dec(a.Lo), dec(b.Lo)
	switch {
	case da == nil && db == nil:
		return 0
	case da == nil:
		return -1
	case db == nil:
		return 1
	}
	if c := da.Cmp(db); c != 0 {
		return c
	}
	switch {
	case a.LoInc == b.LoInc:
		return 0
	case a.LoInc:
		return -1
	}
	return 1
}

// cmpHi compara limites superiores (nil = +inf; fechado fica depois do aberto).
func cmpHi(a, b ir.Interval) int {
	da, db := dec(a.Hi), dec(b.Hi)
	switch {
	case da == nil && db == nil:
		return 0
	case da == nil:
		return 1
	case db == nil:
		return -1
	}
	if c := da.Cmp(db); c != 0 {
		return c
	}
	switch {
	case a.HiInc == b.HiInc:
		return 0
	case a.HiInc:
		return 1
	}
	return -1
}

// touches diz se a (que começa antes) alcança ou encosta no começo de b.
func touches(a, b ir.Interval) bool {
	da, db := dec(a.Hi), dec(b.Lo)
	if da == nil || db == nil {
		return true
	}
	c := da.Cmp(db)
	if c > 0 {
		return true
	}
	return c == 0 && (a.HiInc || b.LoInc)
}

// Normalize ordena e funde intervalos que se sobrepõem ou encostam.
func Normalize(ivs []ir.Interval) []ir.Interval {
	if len(ivs) == 0 {
		return nil
	}
	s := append([]ir.Interval(nil), ivs...)
	sort.SliceStable(s, func(i, j int) bool { return cmpLo(s[i], s[j]) < 0 })
	out := []ir.Interval{s[0]}
	for _, iv := range s[1:] {
		last := &out[len(out)-1]
		if touches(*last, iv) {
			if cmpHi(iv, *last) > 0 {
				last.Hi, last.HiInc = iv.Hi, iv.HiInc
			}
		} else {
			out = append(out, iv)
		}
	}
	return out
}

// IntervalsIntersect diz se dois conjuntos normalizados têm pontos em comum.
func IntervalsIntersect(a, b []ir.Interval) bool {
	for _, x := range a {
		for _, y := range b {
			if ivIntersect(x, y) {
				return true
			}
		}
	}
	return false
}

func ivIntersect(x, y ir.Interval) bool {
	if cmpLo(x, y) > 0 {
		x, y = y, x
	}
	return touches(x, y) && !emptyBetween(x, y)
}

// emptyBetween trata o caso em que x termina exatamente onde y começa, sem
// ponto comum (um dos lados aberto).
func emptyBetween(x, y ir.Interval) bool {
	dx, dy := dec(x.Hi), dec(y.Lo)
	if dx == nil || dy == nil {
		return false
	}
	return dx.Cmp(dy) == 0 && !(x.HiInc && y.LoInc)
}

// IntervalsSubset diz se a ⊆ b (ambos normalizados).
func IntervalsSubset(a, b []ir.Interval) bool {
	for _, x := range a {
		ok := false
		for _, y := range b {
			if cmpLo(y, x) <= 0 && cmpHi(y, x) >= 0 {
				ok = true
				break
			}
		}
		if !ok {
			return false
		}
	}
	return true
}
