package policy

import (
	"fmt"
	"strconv"
	"strings"

	"vou/internal/diag"
	"vou/runtime"
)

// validate aplica as regras semânticas simples (sem expressões).
func validate(p *Policy, ds *diag.List) {
	f := p.File
	checkFields := func(section string, fs []Field) {
		for _, fl := range fs {
			base := section + "." + fl.Name
			bad := func(code, attr, format string, args ...any) {
				path := base
				if attr != "" {
					path += "." + attr
				}
				ds.At(diag.Error, code, f, fl.Line, fl.Col, "", path, "%s: %s", base, fmt.Sprintf(format, args...))
			}
			if fl.Type == "enum" && len(fl.Values) == 0 {
				bad("policy.enum_values", "values", "tipo enum exige `values`")
			}
			if fl.Type != "enum" && len(fl.Values) > 0 {
				bad("policy.field_attr", "values", "`values` só é permitido em tipo enum")
			}
			if (fl.Min != nil || fl.Max != nil) && fl.Type != "int" && fl.Type != "decimal" {
				bad("policy.field_attr", "min", "`min`/`max` só são permitidos em tipos numéricos")
			}
			if fl.Scale != nil && fl.Type != "decimal" {
				bad("policy.field_attr", "scale", "`scale` só é permitido em outputs decimais (tipo é %s)", fl.Type)
			}
			if fl.Rounding != "" && fl.Type != "decimal" {
				bad("policy.field_attr", "rounding", "`rounding` só é permitido em outputs decimais (tipo é %s)", fl.Type)
			}
			if fl.Rounding != "" && fl.Type == "decimal" && fl.Scale == nil {
				bad("policy.rounding_needs_scale", "rounding", "`rounding` exige `scale`")
			}
			if section == "inputs" && !fl.Required && fl.Default == nil {
				bad("policy.optional_needs_default", "required", "input opcional (required: false) exige `default`")
			}
			if fl.Default != nil {
				if msg := defaultMismatch(fl); msg != "" {
					ds.At(diag.Error, "policy.default_type", f, fl.Default.Line, fl.Default.Col, "", base+".default",
						"%s: default incompatível com o tipo %s: %s", base, fl.Type, msg)
				}
			}
		}
	}
	checkFields("inputs", p.Inputs)
	checkFields("vars", p.Vars)
	checkFields("outputs", p.Outputs)

	ids := map[string]int{}
	for i, n := range p.Flow {
		np := fmt.Sprintf("flow[%d]", i)
		if first, dup := ids[n.ID]; dup {
			ds.At(diag.Error, "policy.duplicate_id", f, n.Line, n.Col, n.ID, np+".id", "id duplicado %q (já usado na linha %d)", n.ID, first)
		} else {
			ids[n.ID] = n.Line
		}
		if n.Type == "decision_table" {
			cols := len(n.Inputs) + len(n.Outputs)
			for ri, r := range n.Rows {
				if len(r.Cells) != cols {
					ds.At(diag.Error, "policy.table_columns", f, r.Line, r.Col, n.ID, fmt.Sprintf("%s.rules[%d]", np, ri),
						"linha %d da tabela tem %d células, esperado %d (%d condições + %d saídas)",
						ri, len(r.Cells), cols, len(n.Inputs), len(n.Outputs))
				}
			}
		}
	}

	if p.OnUnresolved == "default" {
		for _, o := range p.Outputs {
			if o.Default == nil {
				ds.At(diag.Error, "policy.on_unresolved_default", f, o.Line, o.Col, "", "outputs."+o.Name,
					"on_unresolved: default exige `default` em todo output; faltando em outputs.%s", o.Name)
			}
		}
	}
	if _, ok := runtime.Rounder(p.Rounding); !ok {
		ds.At(diag.Error, "policy.rounding", f, 0, 0, "", "rounding", "modo de arredondamento inválido %q", p.Rounding)
	}
}

func defaultMismatch(fl Field) string {
	d := fl.Default
	switch fl.Type {
	case "bool":
		if d.Kind != "bool" {
			return "esperado true/false"
		}
	case "int":
		if d.Kind != "number" {
			return "esperado número inteiro"
		}
		if _, err := strconv.ParseInt(d.Text, 10, 64); err != nil {
			return "esperado número inteiro"
		}
	case "decimal":
		if d.Kind != "number" {
			return "esperado número"
		}
	case "string":
		if d.Kind != "string" {
			return "esperado texto"
		}
	case "enum":
		if d.Kind != "string" {
			return "esperado texto"
		}
		ok := false
		for _, v := range fl.Values {
			ok = ok || v == d.Text
		}
		if !ok {
			return "valor fora de values (" + strings.Join(fl.Values, ", ") + ")"
		}
	}
	return ""
}
