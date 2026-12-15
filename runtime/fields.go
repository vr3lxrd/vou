package runtime

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

// FieldSpec é o contrato de um input ou output, tal como declarado na política.
type FieldSpec struct {
	Name     string   `json:"name"`
	Type     string   `json:"type"` // bool | int | decimal | string | enum
	Values   []string `json:"values,omitempty"`
	Required bool     `json:"required"`
	Min      *string  `json:"min,omitempty"`
	Max      *string  `json:"max,omitempty"`
	Default  *string  `json:"default,omitempty"`
	Scale    *int     `json:"scale,omitempty"`
	Rounding string   `json:"rounding,omitempty"`
}

// Violation é uma violação do contrato de input.
type Violation struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

// DefaultValue converte o texto do default no valor de runtime do tipo.
func (f FieldSpec) DefaultValue() (any, error) {
	if f.Default == nil {
		return nil, fmt.Errorf("sem default")
	}
	switch f.Type {
	case "bool":
		return *f.Default == "true", nil
	case "int", "decimal":
		return ParseDec(*f.Default)
	default:
		return *f.Default, nil
	}
}

// Coerce valida o objeto de input contra o contrato e devolve os valores
// tipados (Dec, bool ou string). Os números devem chegar como json.Number,
// nunca float64. Todas as violações são devolvidas, em ordem estável.
func Coerce(specs []FieldSpec, raw map[string]any) (map[string]any, []Violation) {
	var vs []Violation
	out := make(map[string]any, len(specs))
	declared := make(map[string]bool, len(specs))
	for _, f := range specs {
		declared[f.Name] = true
	}
	var extra []string
	for k := range raw {
		if !declared[k] {
			extra = append(extra, k)
		}
	}
	sort.Strings(extra)
	for _, k := range extra {
		vs = append(vs, Violation{k, "campo não declarado"})
	}
	for _, f := range specs {
		v, present := raw[f.Name]
		if !present || v == nil {
			if f.Required {
				vs = append(vs, Violation{f.Name, "campo obrigatório ausente"})
			} else if f.Default != nil {
				dv, err := f.DefaultValue()
				if err != nil {
					vs = append(vs, Violation{f.Name, err.Error()})
				} else {
					out[f.Name] = dv
				}
			}
			continue
		}
		val, err := coerceValue(f, v)
		if err != nil {
			vs = append(vs, Violation{f.Name, err.Error()})
			continue
		}
		out[f.Name] = val
	}
	return out, vs
}

func coerceValue(f FieldSpec, v any) (any, error) {
	switch f.Type {
	case "bool":
		b, ok := v.(bool)
		if !ok {
			return nil, fmt.Errorf("esperado bool, recebido %s", kindOf(v))
		}
		return b, nil
	case "string":
		s, ok := v.(string)
		if !ok {
			return nil, fmt.Errorf("esperado string, recebido %s", kindOf(v))
		}
		return s, nil
	case "enum":
		s, ok := v.(string)
		if !ok {
			return nil, fmt.Errorf("esperado enum, recebido %s", kindOf(v))
		}
		for _, x := range f.Values {
			if x == s {
				return s, nil
			}
		}
		return nil, fmt.Errorf("valor %q fora de values (%s)", s, strings.Join(f.Values, ", "))
	case "int", "decimal":
		n, ok := v.(json.Number)
		if !ok {
			return nil, fmt.Errorf("esperado %s, recebido %s", f.Type, kindOf(v))
		}
		d, err := ParseDec(n.String())
		if err != nil {
			return nil, fmt.Errorf("esperado %s, recebido número inválido %q", f.Type, n.String())
		}
		if f.Type == "int" {
			var r Dec
			r.Reduce(&d)
			if r.Exponent < 0 {
				return nil, fmt.Errorf("esperado int, recebido %s", n.String())
			}
		}
		if f.Min != nil {
			lim := MustDec(*f.Min)
			if d.Cmp(&lim) < 0 {
				return nil, fmt.Errorf("valor %s menor que o mínimo %s", n.String(), *f.Min)
			}
		}
		if f.Max != nil {
			lim := MustDec(*f.Max)
			if d.Cmp(&lim) > 0 {
				return nil, fmt.Errorf("valor %s maior que o máximo %s", n.String(), *f.Max)
			}
		}
		return d, nil
	}
	return nil, fmt.Errorf("tipo desconhecido %q", f.Type)
}

func kindOf(v any) string {
	switch v.(type) {
	case bool:
		return "bool"
	case string:
		return "string"
	case json.Number, float64:
		return "número"
	case nil:
		return "null"
	case []any:
		return "lista"
	case map[string]any:
		return "objeto"
	}
	return fmt.Sprintf("%T", v)
}

// CoerceValue valida um único valor contra o contrato de um campo.
func CoerceValue(f FieldSpec, v any) (any, error) { return coerceValue(f, v) }
