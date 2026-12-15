package ir

import (
	"encoding/json"
	"fmt"

	"vou/runtime"
)

// Spec converte o campo no contrato de runtime.
func (f Field) Spec() runtime.FieldSpec {
	return runtime.FieldSpec{
		Name: f.Name, Type: string(f.Type.Kind), Values: f.Type.Values, Required: f.Required,
		Min: f.Min, Max: f.Max, Default: f.Default, Scale: f.Scale, Rounding: f.Rounding,
	}
}

// Specs converte uma lista de campos.
func Specs(fs []Field) []runtime.FieldSpec {
	out := make([]runtime.FieldSpec, len(fs))
	for i, f := range fs {
		out[i] = f.Spec()
	}
	return out
}

// PolicyID devolve a identificação da política.
func (p *Program) PolicyID() runtime.PolicyID {
	return runtime.PolicyID{Product: p.Product, Version: p.Version, Digest: p.Digest}
}

// Service monta o serviço de runtime cujo motor é o interpretador do IR.
func (p *Program) Service() *runtime.Service {
	return &runtime.Service{
		PolicyID: p.PolicyID(),
		Inputs:   Specs(p.Inputs),
		Outputs:  Specs(p.Outputs),
		Engine:   p.Interpret,
	}
}

type state struct {
	p    *Program
	m    *runtime.Math
	vals map[string]any
	set  map[string]bool
}

// Interpret executa o flow sobre inputs já validados (oráculo do codegen).
func (p *Program) Interpret(in map[string]any) (map[string]any, runtime.Trace, error) {
	s := &state{p: p, m: runtime.NewMath(p.Rounding), vals: map[string]any{}, set: map[string]bool{}}
	for _, f := range p.Inputs {
		s.vals[f.Ref()] = in[f.Name]
	}
	for _, fs := range [][]Field{p.Vars, p.Outputs} {
		for _, f := range fs {
			if f.Default != nil {
				dv, err := f.Spec().DefaultValue()
				if err != nil {
					return nil, nil, err
				}
				s.vals[f.Ref()] = dv
			}
		}
	}
	tr := make(runtime.Trace, 0, len(p.Flow)+len(p.Outputs))
	for i := range p.Flow {
		n := &p.Flow[i]
		var err error
		tr, err = s.node(n, tr)
		if err != nil {
			return nil, tr, err
		}
	}
	return s.finish(tr)
}

func (s *state) fail(n *Node) error {
	if s.m.Err != nil {
		return runtime.EvalError(n.ID, s.m.Err)
	}
	return nil
}

func jv(v any) any {
	if d, ok := v.(runtime.Dec); ok {
		return runtime.JV(d)
	}
	return v
}

func (s *state) assign(n *Node, as []Assign, trace runtime.Assigns) error {
	for _, a := range as {
		v := s.eval(a.X)
		if err := s.fail(n); err != nil {
			return err
		}
		s.vals[a.Ref()] = v
		s.set[a.Ref()] = true
		trace[a.Ref()] = jv(v)
	}
	return nil
}

func (s *state) node(n *Node, tr runtime.Trace) (runtime.Trace, error) {
	switch n.Type {
	case "rule":
		cond := s.eval(n.When).(bool)
		if err := s.fail(n); err != nil {
			return tr, err
		}
		as := runtime.Assigns{}
		outcome, branch := "then", n.Then
		if !cond {
			outcome, branch = "else", n.Else
			if !n.HasElse {
				return append(tr, runtime.RuleEntry(n.ID, "skipped", nil)), nil
			}
		}
		if err := s.assign(n, branch, as); err != nil {
			return tr, err
		}
		return append(tr, runtime.RuleEntry(n.ID, outcome, as)), nil
	case "expression":
		as := runtime.Assigns{}
		if err := s.assign(n, n.Set, as); err != nil {
			return tr, err
		}
		return append(tr, runtime.ExprEntry(n.ID, as)), nil
	}
	// decision_table
	cols := make([]any, len(n.Cols))
	for i, c := range n.Cols {
		cols[i] = s.eval(c)
	}
	if err := s.fail(n); err != nil {
		return tr, err
	}
	hit := -1
	for ri, r := range n.Rows {
		match := true
		for ci, c := range r.Cells {
			if !s.cellMatch(c, cols[ci]) {
				match = false
				break
			}
		}
		if match {
			hit = ri
			break
		}
	}
	if hit < 0 {
		return append(tr, runtime.TableEntry(n.ID, -1, nil)), nil
	}
	row := n.Rows[hit]
	outs := make([]any, len(row.Outs))
	for i, o := range row.Outs {
		outs[i] = s.eval(o)
	}
	if err := s.fail(n); err != nil {
		return tr, err
	}
	as := runtime.Assigns{}
	for i, t := range n.Targets {
		s.vals[t.Ref()] = outs[i]
		s.set[t.Ref()] = true
		as[t.Ref()] = jv(outs[i])
	}
	return append(tr, runtime.TableEntry(n.ID, hit, as)), nil
}

func (s *state) cellMatch(c Cell, v any) bool {
	if c.Any {
		return true
	}
	switch x := v.(type) {
	case runtime.Dec:
		for _, iv := range c.Ivs {
			if ivContains(iv, x) {
				return true
			}
		}
	case bool:
		for _, t := range c.Strs {
			if t == fmt.Sprint(x) {
				return true
			}
		}
	case string:
		for _, t := range c.Strs {
			if t == x {
				return true
			}
		}
	}
	return false
}

func ivContains(iv Interval, x runtime.Dec) bool {
	if iv.Lo != nil {
		lo := runtime.MustDec(*iv.Lo)
		c := x.Cmp(&lo)
		if c < 0 || c == 0 && !iv.LoInc {
			return false
		}
	}
	if iv.Hi != nil {
		hi := runtime.MustDec(*iv.Hi)
		c := x.Cmp(&hi)
		if c > 0 || c == 0 && !iv.HiInc {
			return false
		}
	}
	return true
}

// finish aplica on_unresolved e o arredondamento de saída.
func (s *state) finish(tr runtime.Trace) (map[string]any, runtime.Trace, error) {
	p := s.p
	var unresolved []string
	for _, f := range p.Outputs {
		if !s.set[f.Ref()] {
			unresolved = append(unresolved, f.Name)
		}
	}
	if len(unresolved) > 0 {
		if p.OnUnresolved == "error" {
			return nil, tr, runtime.UnresolvedError(unresolved)
		}
		for _, f := range p.Outputs {
			if !s.set[f.Ref()] {
				s.set[f.Ref()] = true
				tr = append(tr, runtime.DefaultEntry(f.Name, jv(s.vals[f.Ref()])))
			}
		}
	}
	out := make(map[string]any, len(p.Outputs))
	for _, f := range p.Outputs {
		v := s.vals[f.Ref()]
		if d, ok := v.(runtime.Dec); ok {
			if f.Scale != nil {
				mode := f.Rounding
				if mode == "" {
					mode = p.Rounding
				}
				q := s.m.Quantize(d, *f.Scale, mode)
				if s.m.Err != nil {
					return nil, tr, runtime.EvalError(f.Name, s.m.Err)
				}
				if q.Cmp(&d) != 0 {
					tr = append(tr, runtime.RoundEntry(f.Name, d, q))
				}
				out[f.Name] = json.Number(runtime.FmtScale(q, *f.Scale))
			} else {
				out[f.Name] = runtime.JV(d)
			}
			continue
		}
		out[f.Name] = v
	}
	return out, tr, nil
}

func (s *state) eval(e Expr) any {
	m := s.m
	switch x := e.(type) {
	case *Lit:
		switch x.T.Kind {
		case Bool:
			return x.Text == "true"
		case String:
			return x.Text
		}
		return runtime.MustDec(x.Text)
	case *Ref:
		return s.vals[x.NS+"."+x.Name]
	case *Unary:
		v := s.eval(x.X)
		if x.Op == "!" {
			return !v.(bool)
		}
		return m.Neg(v.(runtime.Dec))
	case *Binary:
		return s.binary(x)
	case *Ternary:
		if s.eval(x.C).(bool) {
			return s.eval(x.A)
		}
		return s.eval(x.B)
	case *In:
		v := s.eval(x.X)
		for _, l := range x.List {
			switch t := v.(type) {
			case runtime.Dec:
				ld := runtime.MustDec(l.Text)
				if t.Cmp(&ld) == 0 {
					return true
				}
			case bool:
				if (l.Text == "true") == t {
					return true
				}
			case string:
				if l.Text == t {
					return true
				}
			}
		}
		return false
	case *Call:
		args := make([]runtime.Dec, len(x.Args))
		for i, a := range x.Args {
			args[i] = s.eval(a).(runtime.Dec)
		}
		switch x.Fn {
		case "min":
			return m.Min(args[0], args[1:]...)
		case "max":
			return m.Max(args[0], args[1:]...)
		case "abs":
			return m.Abs(args[0])
		default:
			return m.Round(args[0], args[1], x.Mode)
		}
	}
	panic(fmt.Sprintf("expressão desconhecida %T", e))
}

func (s *state) binary(x *Binary) any {
	m := s.m
	if x.Op == "&&" {
		return s.eval(x.L).(bool) && s.eval(x.R).(bool)
	}
	if x.Op == "||" {
		return s.eval(x.L).(bool) || s.eval(x.R).(bool)
	}
	l, r := s.eval(x.L), s.eval(x.R)
	if ld, ok := l.(runtime.Dec); ok {
		rd := r.(runtime.Dec)
		switch x.Op {
		case "+":
			return m.Add(ld, rd)
		case "-":
			return m.Sub(ld, rd)
		case "*":
			return m.Mul(ld, rd)
		case "/":
			return m.Div(ld, rd)
		}
		c := m.Cmp(ld, rd)
		switch x.Op {
		case "==":
			return c == 0
		case "!=":
			return c != 0
		case "<":
			return c < 0
		case "<=":
			return c <= 0
		case ">":
			return c > 0
		case ">=":
			return c >= 0
		}
	}
	switch x.Op {
	case "==":
		return l == r
	case "!=":
		return l != r
	}
	panic("operador desconhecido " + x.Op)
}
