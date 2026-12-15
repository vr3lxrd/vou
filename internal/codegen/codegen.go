// Package codegen emite o código Go de uma política a partir do IR. A emissão
// é determinística: a mesma política e a mesma versão do compilador geram os
// mesmos bytes.
package codegen

import (
	"fmt"
	"go/format"
	"io/fs"
	"sort"
	"strconv"
	"strings"
	"text/template"

	"vou/internal/ir"
	"vou/runtime"
)

// ApdVersion é a versão do apd usada pelo módulo gerado (a mesma do go.mod do vou).
const ApdVersion = "v3.2.3"

// ModuleName é o módulo Go do código gerado.
const ModuleName = "policysvc"

// Generate devolve os arquivos do módulo gerado (caminho relativo → conteúdo).
func Generate(p *ir.Program) (map[string][]byte, error) {
	files := map[string][]byte{}
	src, err := policySource(p)
	if err != nil {
		return nil, err
	}
	files["policy/policy_gen.go"] = src
	files["Dockerfile"] = []byte(DockerfileTpl)
	files["go.mod"] = []byte(fmt.Sprintf("module %s\n\ngo 1.22\n\nrequire github.com/cockroachdb/apd/v3 %s\n", ModuleName, ApdVersion))
	for path, tpl := range map[string]string{"cmd/server/main.go": serverMain, "cmd/harness/main.go": harnessMain} {
		out, err := render(tpl, nil)
		if err != nil {
			return nil, err
		}
		files[path] = out
	}
	// o runtime vai junto, copiado do código embutido no compilador
	entries, err := fs.ReadDir(runtime.Source, ".")
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || name == "embed.go" || strings.HasSuffix(name, "_test.go") {
			continue
		}
		b, err := fs.ReadFile(runtime.Source, name)
		if err != nil {
			return nil, err
		}
		files["runtime/"+name] = b
	}
	return files, nil
}

func render(tpl string, data any) ([]byte, error) {
	t, err := template.New("gen").Parse(tpl)
	if err != nil {
		return nil, err
	}
	var sb strings.Builder
	if err := t.Execute(&sb, data); err != nil {
		return nil, err
	}
	out, err := format.Source([]byte(sb.String()))
	if err != nil {
		return nil, fmt.Errorf("código gerado inválido: %w\n%s", err, sb.String())
	}
	return out, nil
}

type fieldData struct {
	Name, GoName, GoType string
	Flag                 string // nome da flag "atribuído" (outputs)
}

type data struct {
	Module                      string
	Product, Version, Digest    string
	Rounding                    string
	Consts                      []constData
	Inputs, Vars, Outputs       []fieldData
	InputSpecs, OutputSpecs     string
	VarDefaults, OutputDefaults []string
	Nodes                       []string
	Finalize                    string
	OutputMap                   []string
	TraceCap                    int
	InputConv                   []string
}

type constData struct{ Name, Text string }

func policySource(p *ir.Program) ([]byte, error) {
	c := &consts{}
	g := &gen{c: c}
	d := data{
		Module: ModuleName, Product: p.Product, Version: p.Version, Digest: p.Digest, Rounding: p.Rounding,
		TraceCap: len(p.Flow) + len(p.Outputs)*2,
	}
	for _, f := range p.Inputs {
		d.Inputs = append(d.Inputs, fieldData{Name: f.Name, GoName: "I_" + f.Name, GoType: goType(f.Type)})
		d.InputConv = append(d.InputConv, fmt.Sprintf("I_%s: vals[%q].(%s),", f.Name, f.Name, goType(f.Type)))
	}
	for _, f := range p.Vars {
		d.Vars = append(d.Vars, fieldData{Name: f.Name, GoName: "V_" + f.Name, GoType: goType(f.Type)})
		if f.Default != nil {
			d.VarDefaults = append(d.VarDefaults, fmt.Sprintf("v.V_%s = %s", f.Name, defaultExpr(g, f)))
		}
	}
	for _, f := range p.Outputs {
		d.Outputs = append(d.Outputs, fieldData{Name: f.Name, GoName: "O_" + f.Name, GoType: goType(f.Type), Flag: "S_" + f.Name})
		if f.Default != nil {
			d.OutputDefaults = append(d.OutputDefaults, fmt.Sprintf("o.O_%s = %s", f.Name, defaultExpr(g, f)))
		}
		d.OutputMap = append(d.OutputMap, outputMapEntry(f))
	}
	d.InputSpecs = specsLiteral(p.Inputs)
	d.OutputSpecs = specsLiteral(p.Outputs)
	for i := range p.Flow {
		d.Nodes = append(d.Nodes, genNode(g, &p.Flow[i]))
	}
	d.Finalize = genFinalize(p)
	for _, t := range c.order {
		d.Consts = append(d.Consts, constData{Name: c.names[t], Text: t})
	}
	return render(policyTpl, d)
}

func defaultExpr(g *gen, f ir.Field) string {
	switch {
	case f.Type.Kind == ir.Bool:
		return *f.Default
	case f.Type.IsNumeric():
		return g.c.get(*f.Default)
	}
	return strconv.Quote(*f.Default)
}

func outputMapEntry(f ir.Field) string {
	n := strconv.Quote(f.Name)
	switch {
	case f.Type.IsNumeric() && f.Scale != nil:
		return fmt.Sprintf("%s: json.Number(runtime.FmtScale(o.O_%s, %d)),", n, f.Name, *f.Scale)
	case f.Type.IsNumeric():
		return fmt.Sprintf("%s: runtime.JV(o.O_%s),", n, f.Name)
	}
	return fmt.Sprintf("%s: o.O_%s,", n, f.Name)
}

func specsLiteral(fs []ir.Field) string {
	var sb strings.Builder
	for _, f := range fs {
		fmt.Fprintf(&sb, "{Name: %q, Type: %q, Required: %t", f.Name, string(f.Type.Kind), f.Required)
		if len(f.Type.Values) > 0 {
			var vs []string
			for _, v := range f.Type.Values {
				vs = append(vs, strconv.Quote(v))
			}
			fmt.Fprintf(&sb, ", Values: []string{%s}", strings.Join(vs, ", "))
		}
		if f.Min != nil {
			fmt.Fprintf(&sb, ", Min: sp(%q)", *f.Min)
		}
		if f.Max != nil {
			fmt.Fprintf(&sb, ", Max: sp(%q)", *f.Max)
		}
		if f.Default != nil {
			fmt.Fprintf(&sb, ", Default: sp(%q)", *f.Default)
		}
		if f.Scale != nil {
			fmt.Fprintf(&sb, ", Scale: ip(%d)", *f.Scale)
		}
		if f.Rounding != "" {
			fmt.Fprintf(&sb, ", Rounding: %q", f.Rounding)
		}
		sb.WriteString("},\n")
	}
	return sb.String()
}

func jvExpr(t ir.Type, target string) string {
	if t.IsNumeric() {
		return "runtime.JV(" + target + ")"
	}
	return target
}

func evalErr(id string) string {
	return fmt.Sprintf("if m.Err != nil { return o, tr, runtime.EvalError(%q, m.Err) }\n", id)
}

func setTarget(ns, name string) string {
	t := ident(ns, name)
	if ns == ir.NSOutput {
		return t + " = x\no.S_" + name + " = true\n"
	}
	return t + " = x\n"
}

func genAssigns(g *gen, n *ir.Node, as []ir.Assign) string {
	var sb strings.Builder
	for _, a := range as {
		sb.WriteString("{\nx := " + g.expr(a.X) + "\n")
		sb.WriteString(evalErr(n.ID))
		sb.WriteString(setTarget(a.NS, a.Name))
		fmt.Fprintf(&sb, "as[%q] = %s\n}\n", a.Ref(), jvExpr(a.T, "x"))
	}
	return sb.String()
}

func genNode(g *gen, n *ir.Node) string {
	var sb strings.Builder
	fmt.Fprintf(&sb, "// nó %s (%s)\n{\n", n.ID, n.Type)
	switch n.Type {
	case "rule":
		sb.WriteString("cond := " + g.expr(n.When) + "\n")
		sb.WriteString(evalErr(n.ID))
		sb.WriteString("if cond {\nas := runtime.Assigns{}\n_ = as\n")
		sb.WriteString(genAssigns(g, n, n.Then))
		fmt.Fprintf(&sb, "tr = append(tr, runtime.RuleEntry(%q, \"then\", as))\n} else ", n.ID)
		if n.HasElse {
			sb.WriteString("{\nas := runtime.Assigns{}\n_ = as\n")
			sb.WriteString(genAssigns(g, n, n.Else))
			fmt.Fprintf(&sb, "tr = append(tr, runtime.RuleEntry(%q, \"else\", as))\n}\n", n.ID)
		} else {
			fmt.Fprintf(&sb, "{\ntr = append(tr, runtime.RuleEntry(%q, \"skipped\", nil))\n}\n", n.ID)
		}
	case "expression":
		sb.WriteString("as := runtime.Assigns{}\n")
		sb.WriteString(genAssigns(g, n, n.Set))
		fmt.Fprintf(&sb, "tr = append(tr, runtime.ExprEntry(%q, as))\n", n.ID)
	case "decision_table":
		genTable(g, n, &sb)
	}
	sb.WriteString("}\n")
	return sb.String()
}

func genTable(g *gen, n *ir.Node, sb *strings.Builder) {
	for i, c := range n.Cols {
		fmt.Fprintf(sb, "t%d := %s\n_ = t%d\n", i, g.expr(c), i)
	}
	sb.WriteString(evalErr(n.ID))
	sb.WriteString("hit := -1\nswitch {\n")
	for ri, r := range n.Rows {
		var conds []string
		for ci, cell := range r.Cells {
			if s := cellCond(g, fmt.Sprintf("t%d", ci), n.Cols[ci].Ty(), cell); s != "" {
				conds = append(conds, s)
			}
		}
		cond := "true"
		if len(conds) > 0 {
			cond = strings.Join(conds, " && ")
		}
		fmt.Fprintf(sb, "case %s:\nhit = %d\n", cond, ri)
	}
	sb.WriteString("}\nvar as runtime.Assigns\nswitch hit {\n")
	for ri, r := range n.Rows {
		fmt.Fprintf(sb, "case %d:\nas = runtime.Assigns{}\n", ri)
		for j, o := range r.Outs {
			fmt.Fprintf(sb, "x%d := %s\n", j, g.expr(o))
		}
		sb.WriteString(evalErr(n.ID))
		for j, t := range n.Targets {
			target := ident(t.NS, t.Name)
			fmt.Fprintf(sb, "%s = x%d\n", target, j)
			if t.NS == ir.NSOutput {
				fmt.Fprintf(sb, "o.S_%s = true\n", t.Name)
			}
			fmt.Fprintf(sb, "as[%q] = %s\n", t.Ref(), jvExpr(t.Type, fmt.Sprintf("x%d", j)))
		}
	}
	fmt.Fprintf(sb, "}\ntr = append(tr, runtime.TableEntry(%q, hit, as))\n", n.ID)
}

func cellCond(g *gen, col string, t ir.Type, c ir.Cell) string {
	if c.Any {
		return ""
	}
	var alts []string
	if t.IsNumeric() {
		for _, iv := range c.Ivs {
			var parts []string
			if iv.Lo != nil {
				op := ">"
				if iv.LoInc {
					op = ">="
				}
				parts = append(parts, fmt.Sprintf("m.Cmp(%s, %s) %s 0", col, g.c.get(*iv.Lo), op))
			}
			if iv.Hi != nil {
				op := "<"
				if iv.HiInc {
					op = "<="
				}
				parts = append(parts, fmt.Sprintf("m.Cmp(%s, %s) %s 0", col, g.c.get(*iv.Hi), op))
			}
			if len(parts) == 0 {
				return "true"
			}
			alts = append(alts, "("+strings.Join(parts, " && ")+")")
		}
	} else {
		vals := append([]string(nil), c.Strs...)
		sort.Strings(vals)
		for _, s := range vals {
			if t.Kind == ir.Bool {
				alts = append(alts, fmt.Sprintf("%s == %s", col, s))
			} else {
				alts = append(alts, fmt.Sprintf("%s == %s", col, strconv.Quote(s)))
			}
		}
	}
	return "(" + strings.Join(alts, " || ") + ")"
}

func genFinalize(p *ir.Program) string {
	var sb strings.Builder
	if p.OnUnresolved == "error" {
		sb.WriteString("{\nvar unresolved []string\n")
		for _, f := range p.Outputs {
			fmt.Fprintf(&sb, "if !o.S_%s {\nunresolved = append(unresolved, %q)\n}\n", f.Name, f.Name)
		}
		sb.WriteString("if len(unresolved) > 0 {\nreturn o, tr, runtime.UnresolvedError(unresolved)\n}\n}\n")
	} else {
		for _, f := range p.Outputs {
			fmt.Fprintf(&sb, "if !o.S_%s {\no.S_%s = true\ntr = append(tr, runtime.DefaultEntry(%q, %s))\n}\n",
				f.Name, f.Name, f.Name, jvExpr(f.Type, "o.O_"+f.Name))
		}
	}
	for _, f := range p.Outputs {
		if !f.Type.IsNumeric() || f.Scale == nil {
			continue
		}
		mode := f.Rounding
		if mode == "" {
			mode = p.Rounding
		}
		fmt.Fprintf(&sb, "{\nq := m.Quantize(o.O_%s, %d, %q)\n", f.Name, *f.Scale, mode)
		fmt.Fprintf(&sb, "if m.Err != nil {\nreturn o, tr, runtime.EvalError(%q, m.Err)\n}\n", f.Name)
		fmt.Fprintf(&sb, "if m.Cmp(o.O_%s, q) != 0 {\ntr = append(tr, runtime.RoundEntry(%q, o.O_%s, q))\n}\n", f.Name, f.Name, f.Name)
		fmt.Fprintf(&sb, "o.O_%s = q\n}\n", f.Name)
	}
	return sb.String()
}
