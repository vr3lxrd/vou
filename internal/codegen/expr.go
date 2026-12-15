package codegen

import (
	"fmt"
	"strconv"
	"strings"

	"vou/internal/ir"
)

// consts agrupa constantes decimais, em ordem determinística de primeiro uso.
type consts struct {
	names map[string]string
	order []string
}

func (c *consts) get(text string) string {
	if c.names == nil {
		c.names = map[string]string{}
	}
	if n, ok := c.names[text]; ok {
		return n
	}
	n := "c" + strconv.Itoa(len(c.order))
	c.names[text] = n
	c.order = append(c.order, text)
	return n
}

func goType(t ir.Type) string {
	switch {
	case t.Kind == ir.Bool:
		return "bool"
	case t.IsNumeric():
		return "runtime.Dec"
	}
	return "string"
}

func ident(ns, name string) string {
	switch ns {
	case ir.NSInput:
		return "in.I_" + name
	case ir.NSVar:
		return "v.V_" + name
	}
	return "o.O_" + name
}

type gen struct{ c *consts }

func (g *gen) lit(l *ir.Lit) string {
	switch {
	case l.T.Kind == ir.Bool:
		return l.Text
	case l.T.Kind == ir.String:
		return strconv.Quote(l.Text)
	}
	return g.c.get(l.Text)
}

func (g *gen) expr(e ir.Expr) string {
	switch x := e.(type) {
	case *ir.Lit:
		return g.lit(x)
	case *ir.Ref:
		return ident(x.NS, x.Name)
	case *ir.Unary:
		if x.Op == "!" {
			return "(!" + g.expr(x.X) + ")"
		}
		return "m.Neg(" + g.expr(x.X) + ")"
	case *ir.Binary:
		return g.binary(x)
	case *ir.Ternary:
		t := goType(x.T)
		return fmt.Sprintf("runtime.Cond(%s, func() %s { return %s }, func() %s { return %s })",
			g.expr(x.C), t, g.conv(x.A, x.T), t, g.conv(x.B, x.T))
	case *ir.In:
		var items []string
		for i := range x.List {
			items = append(items, g.lit(&x.List[i]))
		}
		fn := "runtime.InStr"
		switch {
		case x.X.Ty().IsNumeric():
			return fmt.Sprintf("runtime.InDec(m, %s, %s)", g.expr(x.X), strings.Join(items, ", "))
		case x.X.Ty().Kind == ir.Bool:
			fn = "runtime.InBool"
		}
		return fmt.Sprintf("%s(%s, %s)", fn, g.expr(x.X), strings.Join(items, ", "))
	case *ir.Call:
		var args []string
		for _, a := range x.Args {
			args = append(args, g.expr(a))
		}
		switch x.Fn {
		case "min":
			return "m.Min(" + strings.Join(args, ", ") + ")"
		case "max":
			return "m.Max(" + strings.Join(args, ", ") + ")"
		case "abs":
			return "m.Abs(" + args[0] + ")"
		}
		return fmt.Sprintf("m.Round(%s, %s, %s)", args[0], args[1], strconv.Quote(x.Mode))
	}
	panic(fmt.Sprintf("codegen: expressão desconhecida %T", e))
}

// conv é expr; separado para deixar claro que ramos do ternário já têm o
// mesmo tipo Go (int e decimal são ambos runtime.Dec).
func (g *gen) conv(e ir.Expr, _ ir.Type) string { return g.expr(e) }

func (g *gen) binary(x *ir.Binary) string {
	l, r := g.expr(x.L), g.expr(x.R)
	switch x.Op {
	case "&&", "||":
		return fmt.Sprintf("(%s %s %s)", l, x.Op, r)
	case "+":
		return fmt.Sprintf("m.Add(%s, %s)", l, r)
	case "-":
		return fmt.Sprintf("m.Sub(%s, %s)", l, r)
	case "*":
		return fmt.Sprintf("m.Mul(%s, %s)", l, r)
	case "/":
		return fmt.Sprintf("m.Div(%s, %s)", l, r)
	}
	if x.L.Ty().IsNumeric() {
		return fmt.Sprintf("(m.Cmp(%s, %s) %s 0)", l, r, x.Op)
	}
	return fmt.Sprintf("(%s %s %s)", l, x.Op, r)
}
