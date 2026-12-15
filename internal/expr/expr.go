// Package expr faz o parse de expressões (sintaxe CEL via parser do cel-go) e
// o type-check com a semântica numérica decimal do vou. Só um subconjunto da
// linguagem é aceito.
package expr

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"cel.dev/cel-go/common"
	celast "cel.dev/cel-go/common/ast"
	"cel.dev/cel-go/common/types"
	"cel.dev/cel-go/parser"

	"vou/internal/ir"
	"vou/runtime"
)

// Scope resolve nomes com namespace.
type Scope interface {
	Lookup(ns, name string) (ir.Type, error)
}

var celParser *parser.Parser

func init() {
	var err error
	// sem macros: exists, all, map, filter, has... viram chamadas comuns e
	// são rejeitadas pelo checker como construções não suportadas. Usa só o
	// parser (sem o ambiente completo do CEL) para manter o WASM menor.
	celParser, err = parser.NewParser(parser.Macros())
	if err != nil {
		panic(err)
	}
}

type checker struct {
	src    []rune
	ast    *celast.AST
	scope  Scope
	policy string // modo de arredondamento da política
}

// Compile faz parse e type-check de src. rounding é o modo da política,
// usado por round() sem modo explícito.
func Compile(src string, sc Scope, rounding string) (ir.Expr, error) {
	src = rewriteVar(src)
	ast, errs := celParser.Parse(common.NewTextSource(src))
	if errs != nil && len(errs.GetErrors()) > 0 {
		return nil, fmt.Errorf("sintaxe CEL inválida: %s", firstLine(errs.ToDisplayString()))
	}
	c := &checker{src: []rune(src), ast: ast, scope: sc, policy: rounding}
	return c.expr(c.ast.Expr())
}

func firstLine(s string) string {
	if i := strings.IndexByte(s, '\n'); i >= 0 {
		return s[:i]
	}
	return s
}

var numText = regexp.MustCompile(`^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$`)

func (c *checker) text(e celast.Expr) string {
	if r, ok := c.ast.SourceInfo().GetOffsetRange(e.ID()); ok && int(r.Start) >= 0 && int(r.Stop) <= len(c.src) && r.Start < r.Stop {
		return strings.TrimSpace(string(c.src[r.Start:r.Stop]))
	}
	return ""
}

func (c *checker) expr(e celast.Expr) (ir.Expr, error) {
	switch e.Kind() {
	case celast.LiteralKind:
		return c.literal(e)
	case celast.IdentKind:
		return nil, fmt.Errorf("referência %q sem campo: use input.<nome>, var.<nome> ou output.<nome>", e.AsIdent())
	case celast.SelectKind:
		return c.ref(e)
	case celast.CallKind:
		return c.call(e)
	case celast.ListKind:
		return nil, fmt.Errorf("construção não suportada: lista fora de `in`")
	case celast.MapKind, celast.StructKind:
		return nil, fmt.Errorf("construção não suportada: mapa/struct literal")
	case celast.ComprehensionKind:
		return nil, fmt.Errorf("construção não suportada: macro de comprehension")
	}
	return nil, fmt.Errorf("construção não suportada")
}

func (c *checker) literal(e celast.Expr) (ir.Expr, error) {
	switch v := e.AsLiteral().(type) {
	case types.Bool:
		return &ir.Lit{T: ir.Type{Kind: ir.Bool}, Text: strconv.FormatBool(bool(v))}, nil
	case types.String:
		return &ir.Lit{T: ir.Type{Kind: ir.String}, Text: string(v)}, nil
	case types.Int:
		t := c.text(e)
		if !numText.MatchString(t) {
			t = strconv.FormatInt(int64(v), 10)
		}
		return &ir.Lit{T: ir.Type{Kind: ir.Int}, Text: normNum(t)}, nil
	case types.Double:
		t := c.text(e)
		if !numText.MatchString(t) {
			t = strconv.FormatFloat(float64(v), 'g', -1, 64)
		}
		t = normNum(t)
		if _, err := runtime.ParseDec(t); err != nil {
			return nil, fmt.Errorf("literal numérico inválido %q", t)
		}
		return &ir.Lit{T: ir.Type{Kind: ir.Decimal}, Text: t}, nil
	case types.Uint:
		return nil, fmt.Errorf("construção não suportada: literal uint")
	case types.Bytes:
		return nil, fmt.Errorf("construção não suportada: literal bytes")
	}
	return nil, fmt.Errorf("construção não suportada: literal %v", e.AsLiteral())
}

// normNum remove '+' inicial e normaliza ".5" e "5." para decimais válidos.
func normNum(t string) string {
	t = strings.TrimPrefix(t, "+")
	neg := strings.HasPrefix(t, "-")
	t = strings.TrimPrefix(t, "-")
	if strings.HasPrefix(t, ".") {
		t = "0" + t
	}
	t = strings.Replace(t, ".e", ".0e", 1)
	t = strings.Replace(t, ".E", ".0E", 1)
	if strings.HasSuffix(t, ".") {
		t += "0"
	}
	if neg {
		t = "-" + t
	}
	return t
}

func (c *checker) ref(e celast.Expr) (ir.Expr, error) {
	sel := e.AsSelect()
	if sel.IsTestOnly() {
		return nil, fmt.Errorf("construção não suportada: has()")
	}
	op := sel.Operand()
	if op.Kind() != celast.IdentKind {
		return nil, fmt.Errorf("construção não suportada: acesso encadeado a campo")
	}
	ns, name := op.AsIdent(), sel.FieldName()
	if ns == varAlias {
		ns = ir.NSVar
	}
	switch ns {
	case ir.NSInput, ir.NSVar, ir.NSOutput:
	default:
		return nil, fmt.Errorf("namespace desconhecido %q: use input, var ou output", ns)
	}
	t, err := c.scope.Lookup(ns, name)
	if err != nil {
		return nil, err
	}
	return &ir.Ref{NS: ns, Name: name, T: t}, nil
}

var binOps = map[string]string{
	"_+_": "+", "_-_": "-", "_*_": "*", "_/_": "/",
	"_==_": "==", "_!=_": "!=", "_<_": "<", "_<=_": "<=", "_>_": ">", "_>=_": ">=",
	"_&&_": "&&", "_||_": "||",
}

func (c *checker) call(e celast.Expr) (ir.Expr, error) {
	call := e.AsCall()
	fn := call.FunctionName()
	if call.IsMemberFunction() {
		return nil, fmt.Errorf("construção não suportada: chamada de método .%s()", fn)
	}
	args := call.Args()
	switch fn {
	case "!_":
		x, err := c.expr(args[0])
		if err != nil {
			return nil, err
		}
		if x.Ty().Kind != ir.Bool {
			return nil, fmt.Errorf("operador ! exige bool, recebeu %s", x.Ty())
		}
		return &ir.Unary{Op: "!", X: x, T: ir.Type{Kind: ir.Bool}}, nil
	case "-_":
		x, err := c.expr(args[0])
		if err != nil {
			return nil, err
		}
		if !x.Ty().IsNumeric() {
			return nil, fmt.Errorf("operador - exige número, recebeu %s", x.Ty())
		}
		return &ir.Unary{Op: "-", X: x, T: x.Ty()}, nil
	case "_?_:_":
		return c.ternary(args)
	case "@in":
		return c.in(args)
	case "min", "max", "abs", "round":
		return c.builtin(fn, args)
	}
	if op, ok := binOps[fn]; ok {
		l, err := c.expr(args[0])
		if err != nil {
			return nil, err
		}
		r, err := c.expr(args[1])
		if err != nil {
			return nil, err
		}
		return binary(op, l, r)
	}
	switch fn {
	case "_%_":
		return nil, fmt.Errorf("construção não suportada: operador %%")
	case "_[_]":
		return nil, fmt.Errorf("construção não suportada: indexação")
	}
	return nil, fmt.Errorf("construção não suportada: função %q", fn)
}

func numResult(l, r ir.Type) ir.Type {
	if l.Kind == ir.Int && r.Kind == ir.Int {
		return ir.Type{Kind: ir.Int}
	}
	return ir.Type{Kind: ir.Decimal}
}

func binary(op string, l, r ir.Expr) (ir.Expr, error) {
	lt, rt := l.Ty(), r.Ty()
	bad := func() (ir.Expr, error) {
		return nil, fmt.Errorf("operação %s entre tipos incompatíveis: %s e %s", op, lt, rt)
	}
	switch op {
	case "+", "-", "*":
		if !lt.IsNumeric() || !rt.IsNumeric() {
			return bad()
		}
		return &ir.Binary{Op: op, L: l, R: r, T: numResult(lt, rt)}, nil
	case "/":
		if !lt.IsNumeric() || !rt.IsNumeric() {
			return bad()
		}
		return &ir.Binary{Op: op, L: l, R: r, T: ir.Type{Kind: ir.Decimal}}, nil
	case "<", "<=", ">", ">=":
		if !lt.IsNumeric() || !rt.IsNumeric() {
			return bad()
		}
	case "&&", "||":
		if lt.Kind != ir.Bool || rt.Kind != ir.Bool {
			return bad()
		}
	case "==", "!=":
		switch {
		case lt.IsNumeric() && rt.IsNumeric():
		case lt.Kind == ir.Bool && rt.Kind == ir.Bool:
		case lt.IsText() && rt.IsText():
			if err := checkEnumSides(l, r); err != nil {
				return nil, err
			}
		default:
			return bad()
		}
	}
	return &ir.Binary{Op: op, L: l, R: r, T: ir.Type{Kind: ir.Bool}}, nil
}

// checkEnumSides valida comparações envolvendo enum.
func checkEnumSides(l, r ir.Expr) error {
	lt, rt := l.Ty(), r.Ty()
	if lt.Kind == ir.Enum && rt.Kind == ir.Enum && !sameSet(lt.Values, rt.Values) {
		return fmt.Errorf("comparação entre enums com values diferentes: %s e %s", lt, rt)
	}
	for _, p := range [][2]ir.Expr{{l, r}, {r, l}} {
		if p[0].Ty().Kind != ir.Enum {
			continue
		}
		if lit, ok := p[1].(*ir.Lit); ok && lit.T.Kind == ir.String {
			if err := InEnum(p[0].Ty(), lit.Text); err != nil {
				return err
			}
		}
	}
	return nil
}

// InEnum confere se v pertence aos values do enum.
func InEnum(t ir.Type, v string) error {
	for _, x := range t.Values {
		if x == v {
			return nil
		}
	}
	return fmt.Errorf("valor inválido %q para enum (aceitos: %s)", v, strings.Join(t.Values, ", "))
}

func sameSet(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	m := map[string]bool{}
	for _, x := range a {
		m[x] = true
	}
	for _, x := range b {
		if !m[x] {
			return false
		}
	}
	return true
}

func (c *checker) ternary(args []celast.Expr) (ir.Expr, error) {
	cond, err := c.expr(args[0])
	if err != nil {
		return nil, err
	}
	a, err := c.expr(args[1])
	if err != nil {
		return nil, err
	}
	b, err := c.expr(args[2])
	if err != nil {
		return nil, err
	}
	if cond.Ty().Kind != ir.Bool {
		return nil, fmt.Errorf("condição do ternário deve ser bool, recebeu %s", cond.Ty())
	}
	at, bt := a.Ty(), b.Ty()
	var t ir.Type
	switch {
	case at.IsNumeric() && bt.IsNumeric():
		t = numResult(at, bt)
	case at.Kind == ir.Bool && bt.Kind == ir.Bool:
		t = at
	case at.Kind == ir.Enum && bt.Kind == ir.Enum && sameSet(at.Values, bt.Values):
		t = at
	case at.IsText() && bt.IsText():
		t = ir.Type{Kind: ir.String}
	default:
		return nil, fmt.Errorf("ramos do ternário com tipos incompatíveis: %s e %s", at, bt)
	}
	return &ir.Ternary{C: cond, A: a, B: b, T: t}, nil
}

func (c *checker) in(args []celast.Expr) (ir.Expr, error) {
	x, err := c.expr(args[0])
	if err != nil {
		return nil, err
	}
	if args[1].Kind() != celast.ListKind {
		return nil, fmt.Errorf("`in` exige lista literal à direita")
	}
	var list []ir.Lit
	for _, el := range args[1].AsList().Elements() {
		ex, err := c.expr(el)
		if err != nil {
			return nil, err
		}
		lit, ok := litOf(ex)
		if !ok {
			return nil, fmt.Errorf("`in` exige lista de literais")
		}
		xt := x.Ty()
		switch {
		case xt.IsNumeric() && lit.T.IsNumeric():
		case xt.Kind == ir.Bool && lit.T.Kind == ir.Bool:
		case xt.IsText() && lit.T.Kind == ir.String:
			if xt.Kind == ir.Enum {
				if err := InEnum(xt, lit.Text); err != nil {
					return nil, err
				}
			}
		default:
			return nil, fmt.Errorf("`in` compara %s com literal %s", xt, lit.T)
		}
		list = append(list, lit)
	}
	if len(list) == 0 {
		return nil, fmt.Errorf("`in` exige lista não vazia")
	}
	return &ir.In{X: x, List: list}, nil
}

// litOf aceita literal ou literal numérico negado.
func litOf(e ir.Expr) (ir.Lit, bool) {
	switch x := e.(type) {
	case *ir.Lit:
		return *x, true
	case *ir.Unary:
		if l, ok := x.X.(*ir.Lit); ok && x.Op == "-" && l.T.IsNumeric() {
			return ir.Lit{T: l.T, Text: "-" + strings.TrimPrefix(l.Text, "-")}, true
		}
	}
	return ir.Lit{}, false
}

func (c *checker) builtin(fn string, args []celast.Expr) (ir.Expr, error) {
	var xs []ir.Expr
	for _, a := range args {
		// o 3º argumento de round é um modo literal, tratado à parte
		x, err := c.expr(a)
		if err != nil {
			return nil, err
		}
		xs = append(xs, x)
	}
	numeric := func(i int) error {
		if !xs[i].Ty().IsNumeric() {
			return fmt.Errorf("%s: argumento %d deve ser número, recebeu %s", fn, i+1, xs[i].Ty())
		}
		return nil
	}
	switch fn {
	case "min", "max":
		if len(xs) < 2 {
			return nil, fmt.Errorf("%s exige ao menos 2 argumentos", fn)
		}
		t := ir.Type{Kind: ir.Int}
		for i := range xs {
			if err := numeric(i); err != nil {
				return nil, err
			}
			t = numResult(t, xs[i].Ty())
		}
		return &ir.Call{Fn: fn, Args: xs, T: t}, nil
	case "abs":
		if len(xs) != 1 {
			return nil, fmt.Errorf("abs exige 1 argumento")
		}
		if err := numeric(0); err != nil {
			return nil, err
		}
		return &ir.Call{Fn: fn, Args: xs, T: xs[0].Ty()}, nil
	default: // round
		if len(xs) != 2 && len(xs) != 3 {
			return nil, fmt.Errorf("round exige (x, casas[, modo])")
		}
		if err := numeric(0); err != nil {
			return nil, err
		}
		if xs[1].Ty().Kind != ir.Int {
			return nil, fmt.Errorf("round: número de casas deve ser int, recebeu %s", xs[1].Ty())
		}
		mode := c.policy
		if len(xs) == 3 {
			lit, ok := xs[2].(*ir.Lit)
			if !ok || lit.T.Kind != ir.String {
				return nil, fmt.Errorf("round: modo deve ser um texto literal (%s)", strings.Join(runtime.RoundModes, ", "))
			}
			if _, ok := runtime.Rounder(lit.Text); !ok {
				return nil, fmt.Errorf("round: modo inválido %q (aceitos: %s)", lit.Text, strings.Join(runtime.RoundModes, ", "))
			}
			mode = lit.Text
		}
		return &ir.Call{Fn: fn, Args: xs[:2], Mode: mode, T: ir.Type{Kind: ir.Decimal}}, nil
	}
}

// Assignable confere se e pode ser atribuída a um alvo do tipo target.
func Assignable(target ir.Type, e ir.Expr) error {
	et := e.Ty()
	switch target.Kind {
	case ir.Bool:
		if et.Kind == ir.Bool {
			return nil
		}
	case ir.Int:
		if et.Kind == ir.Int {
			return nil
		}
	case ir.Decimal:
		if et.IsNumeric() {
			return nil
		}
	case ir.String:
		if et.IsText() {
			return nil
		}
	case ir.Enum:
		if lit, ok := e.(*ir.Lit); ok && lit.T.Kind == ir.String {
			return InEnum(target, lit.Text)
		}
		if et.Kind == ir.Enum {
			for _, v := range et.Values {
				if InEnum(target, v) != nil {
					return fmt.Errorf("enum %s não cabe em %s", et, target)
				}
			}
			return nil
		}
	}
	return fmt.Errorf("tipos incompatíveis: alvo é %s, expressão é %s", target, et)
}

// `var` é identificador reservado no CEL; o namespace var.* do vou é
// reescrito para um alias antes do parse.
const varAlias = "__var"

func rewriteVar(src string) string {
	rs := []rune(src)
	var out strings.Builder
	isIdent := func(r rune) bool {
		return r == '_' || r >= '0' && r <= '9' || r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z'
	}
	for i := 0; i < len(rs); {
		r := rs[i]
		switch {
		case r == '"' || r == '\'':
			j := i + 1
			for j < len(rs) && rs[j] != r {
				if rs[j] == '\\' {
					j++
				}
				j++
			}
			if j >= len(rs) {
				j = len(rs) - 1
			}
			out.WriteString(string(rs[i : j+1]))
			i = j + 1
		case isIdent(r):
			j := i
			for j < len(rs) && isIdent(rs[j]) {
				j++
			}
			word := string(rs[i:j])
			k := j
			for k < len(rs) && rs[k] == ' ' {
				k++
			}
			p := i - 1
			for p >= 0 && rs[p] == ' ' {
				p--
			}
			afterDot := p >= 0 && rs[p] == '.'
			if word == "var" && !afterDot && k < len(rs) && rs[k] == '.' {
				word = varAlias
			}
			out.WriteString(word)
			i = j
		default:
			out.WriteRune(r)
			i++
		}
	}
	return out.String()
}
