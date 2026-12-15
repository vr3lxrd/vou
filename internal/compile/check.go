// Package compile encadeia as etapas de validação: schema → parse → expressões
// → análise estática, produzindo o IR tipado.
package compile

import (
	"fmt"
	"strings"

	"vou/internal/analysis"
	"vou/internal/diag"
	"vou/internal/expr"
	"vou/internal/ir"
	"vou/internal/policy"
	"vou/internal/schema"
)

// Result é o resultado do check.
type Result struct {
	Doc    *schema.Doc
	Policy *policy.Policy
	Prog   *ir.Program // nil se houve erro
	Diags  diag.List
}

// Check executa `vou check` sobre o arquivo de política.
func Check(path string) *Result {
	doc, err := schema.Load(path)
	if err != nil {
		r := &Result{}
		r.Diags.At(diag.Error, "file.parse", path, 0, 0, "", "", "%v", err)
		return r
	}
	return CheckDoc(doc)
}

// CheckSource faz o check de um texto em memória (usado pelo WASM). format é
// "yaml" ou "json".
func CheckSource(name string, src []byte, format string) *Result {
	doc, err := schema.LoadBytes(name, src, format)
	if err != nil {
		r := &Result{}
		r.Diags.At(diag.Error, "file.parse", name, schema.ErrLine(err), 0, "", "", "%v", err)
		return r
	}
	return CheckDoc(doc)
}

// CheckDoc executa as etapas sobre um documento já carregado.
func CheckDoc(doc *schema.Doc) *Result {
	r := &Result{Doc: doc}
	if ds := doc.ValidatePolicy(); len(ds) > 0 {
		r.Diags = append(r.Diags, ds...)
		return r
	}
	pol, ds := policy.Parse(doc)
	r.Policy = pol
	r.Diags = append(r.Diags, ds...)
	if r.Diags.HasErrors() {
		return r
	}
	prog, ds := Build(pol)
	r.Diags = append(r.Diags, ds...)
	if r.Diags.HasErrors() {
		return r
	}
	r.Diags = append(r.Diags, analysis.Analyze(prog)...)
	if !r.Diags.HasErrors() {
		r.Prog = prog
	}
	return r
}

type scope struct{ p *ir.Program }

func (s scope) Lookup(ns, name string) (ir.Type, error) {
	f, ok := s.p.Field(ns, name)
	if !ok {
		return ir.Type{}, fmt.Errorf("nome não declarado: %s.%s", ns, name)
	}
	return f.Type, nil
}

func fieldsOf(ns string, fs []policy.Field) []ir.Field {
	out := make([]ir.Field, len(fs))
	for i, f := range fs {
		out[i] = ir.Field{NS: ns, Name: f.Name, Type: ir.Type{Kind: ir.Kind(f.Type), Values: f.Values},
			Required: f.Required, Min: f.Min, Max: f.Max, Scale: f.Scale, Rounding: f.Rounding, Line: f.Line}
		if f.Default != nil {
			t := f.Default.Text
			out[i].Default = &t
		}
	}
	return out
}

// Build converte o modelo da política no IR, checando nomes e tipos.
func Build(pol *policy.Policy) (*ir.Program, diag.List) {
	var ds diag.List
	p := &ir.Program{
		Product: pol.Product, Version: pol.Version, Description: pol.Description,
		Digest: pol.Digest, File: pol.File, Rounding: pol.Rounding, OnUnresolved: pol.OnUnresolved,
		Inputs:  fieldsOf(ir.NSInput, pol.Inputs),
		Vars:    fieldsOf(ir.NSVar, pol.Vars),
		Outputs: fieldsOf(ir.NSOutput, pol.Outputs),
	}
	b := &builder{p: p, sc: scope{p}, ds: &ds, file: pol.File}
	for i, n := range pol.Flow {
		p.Flow = append(p.Flow, b.node(i, n))
	}
	return p, ds
}

type builder struct {
	p    *ir.Program
	sc   scope
	ds   *diag.List
	file string
	cur  string // id do nó em construção
}

func (b *builder) errf(code string, line, col int, path, format string, args ...any) {
	b.ds.At(diag.Error, code, b.file, line, col, b.cur, path, format, args...)
}

// exprCode classifica o erro do checker de expressões num código estável.
func exprCode(msg string) string {
	switch {
	case strings.HasPrefix(msg, "sintaxe"):
		return "expr.syntax"
	case strings.Contains(msg, "não suportada"):
		return "expr.unsupported"
	case strings.HasPrefix(msg, "nome não declarado"), strings.HasPrefix(msg, "namespace desconhecido"), strings.Contains(msg, "sem campo"):
		return "name.undeclared"
	case strings.Contains(msg, "inválido") && strings.Contains(msg, "enum"):
		return "type.enum_value"
	}
	return "type.mismatch"
}

func (b *builder) compile(s policy.Scalar, path string) (ir.Expr, bool) {
	e, err := expr.Compile(s.Text, b.sc, b.p.Rounding)
	if err != nil {
		b.errf(exprCode(err.Error()), s.Line, s.Col, path, "expressão %q: %v", s.Text, err)
		return nil, false
	}
	return e, true
}

// target resolve "ns.nome" de um alvo de atribuição.
func (b *builder) target(t string, line, col int, path string) (ir.Field, bool) {
	ns, name, _ := strings.Cut(t, ".")
	if ns == ir.NSInput {
		b.errf("assign.input_readonly", line, col, path, "atribuição a %s: o namespace input é somente leitura", t)
		return ir.Field{}, false
	}
	f, ok := b.p.Field(ns, name)
	if !ok {
		b.errf("name.undeclared", line, col, path, "alvo não declarado: %s", t)
		return ir.Field{}, false
	}
	return f, true
}

func (b *builder) assigns(base string, as []policy.Assign) []ir.Assign {
	var out []ir.Assign
	for _, a := range as {
		path := fmt.Sprintf("%s[%q]", base, a.Target)
		f, ok := b.target(a.Target, a.Line, a.Col, path)
		x, ok2 := b.compile(a.Expr, path)
		if !ok || !ok2 {
			continue
		}
		if err := expr.Assignable(f.Type, x); err != nil {
			b.errf("type.mismatch", a.Expr.Line, a.Expr.Col, path, "atribuição a %s: %v", a.Target, err)
			continue
		}
		out = append(out, ir.Assign{NS: f.NS, Name: f.Name, T: f.Type, X: x, Line: a.Expr.Line, Col: a.Expr.Col, Path: path})
	}
	return out
}

func (b *builder) node(idx int, n policy.Node) ir.Node {
	b.cur = n.ID
	np := fmt.Sprintf("flow[%d]", idx)
	out := ir.Node{ID: n.ID, Type: n.Type, Line: n.Line, Col: n.Col, Path: np, HitPolicy: n.HitPolicy, HasElse: n.HasElse}
	switch n.Type {
	case "rule":
		out.WhenPath = np + ".when"
		if w, ok := b.compile(n.When, out.WhenPath); ok {
			if w.Ty().Kind != ir.Bool {
				b.errf("node.when_type", n.When.Line, n.When.Col, out.WhenPath, "`when` deve ser bool, mas a expressão é %s", w.Ty())
			} else {
				out.When = w
			}
		}
		out.Then = b.assigns(np+".then", n.Then)
		out.Else = b.assigns(np+".else", n.Else)
	case "expression":
		out.Set = b.assigns(np+".set", n.Set)
	case "decision_table":
		b.table(np, n, &out)
	}
	return out
}

func (b *builder) table(np string, n policy.Node, out *ir.Node) {
	var colTypes []ir.Type
	colsOK := true
	for i, in := range n.Inputs {
		path := fmt.Sprintf("%s.inputs[%d]", np, i)
		out.ColPaths = append(out.ColPaths, path)
		x, ok := b.compile(in, path)
		if !ok {
			colsOK = false
			colTypes = append(colTypes, ir.Type{})
			out.Cols = append(out.Cols, nil)
			continue
		}
		out.Cols = append(out.Cols, x)
		colTypes = append(colTypes, x.Ty())
	}
	targetsOK := true
	for i, t := range n.Outputs {
		f, ok := b.target(t.Target, t.Expr.Line, t.Expr.Col, fmt.Sprintf("%s.outputs[%d]", np, i))
		if !ok {
			targetsOK = false
			continue
		}
		out.Targets = append(out.Targets, f)
	}
	if !colsOK || !targetsOK {
		return
	}
	nc := len(n.Inputs)
	for ri, r := range n.Rows {
		if len(r.Cells) != nc+len(n.Outputs) {
			continue // já reportado na validação semântica
		}
		row := ir.Row{Line: r.Line, Col: r.Col}
		ok := true
		for i := 0; i < nc; i++ {
			cell, err := expr.ParseCell(r.Cells[i].Text, colTypes[i])
			if err != nil {
				b.errf("cell.invalid", r.Cells[i].Line, r.Cells[i].Col, fmt.Sprintf("%s.rules[%d][%d]", np, ri, i),
					"linha %d, coluna %d (%s): %v", ri, i, n.Inputs[i].Text, err)
				ok = false
			}
			row.Cells = append(row.Cells, cell)
		}
		for j, t := range out.Targets {
			c := r.Cells[nc+j]
			path := fmt.Sprintf("%s.rules[%d][%d]", np, ri, nc+j)
			x, xok := b.compile(c, path)
			if !xok {
				ok = false
				continue
			}
			if err := expr.Assignable(t.Type, x); err != nil {
				b.errf("type.mismatch", c.Line, c.Col, path, "linha %d, saída %s: %v", ri, t.Ref(), err)
				ok = false
				continue
			}
			row.Outs = append(row.Outs, x)
		}
		if ok {
			out.Rows = append(out.Rows, row)
		}
	}
}
