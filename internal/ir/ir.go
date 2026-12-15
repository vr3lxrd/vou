// Package ir define o IR tipado da política: o ponto comum entre a análise
// estática, o interpretador (oráculo) e o gerador de código.
package ir

import (
	"strings"
)

type Kind string

const (
	Bool    Kind = "bool"
	Int     Kind = "int"
	Decimal Kind = "decimal"
	String  Kind = "string"
	Enum    Kind = "enum"
)

// Type é o tipo de uma expressão ou campo.
type Type struct {
	Kind   Kind
	Values []string // só para Enum
}

func (t Type) String() string {
	if t.Kind == Enum {
		return "enum(" + strings.Join(t.Values, "|") + ")"
	}
	return string(t.Kind)
}

func (t Type) IsNumeric() bool { return t.Kind == Int || t.Kind == Decimal }

// IsText vale para string e enum.
func (t Type) IsText() bool { return t.Kind == String || t.Kind == Enum }

// Namespaces.
const (
	NSInput  = "input"
	NSVar    = "var"
	NSOutput = "output"
)

// Field é um input, var ou output.
type Field struct {
	NS       string
	Name     string
	Type     Type
	Required bool
	Min, Max *string
	Default  *string // texto do default: número, texto ou true/false
	Scale    *int
	Rounding string
	Line     int
}

func (f Field) Ref() string { return f.NS + "." + f.Name }

// Expr é uma expressão tipada.
type Expr interface{ Ty() Type }

type (
	// Lit é um literal; Text é o número em texto, o conteúdo da string ou true/false.
	Lit struct {
		T    Type
		Text string
	}
	Ref struct {
		NS, Name string
		T        Type
	}
	Unary struct { // "!" ou "-"
		Op string
		X  Expr
		T  Type
	}
	Binary struct { // + - * / == != < <= > >= && ||
		Op   string
		L, R Expr
		T    Type
	}
	Ternary struct {
		C, A, B Expr
		T       Type
	}
	In struct {
		X    Expr
		List []Lit
	}
	// Call: min, max, abs, round. Para round, Mode já vem resolvido.
	Call struct {
		Fn   string
		Args []Expr
		Mode string
		T    Type
	}
)

func (e *Lit) Ty() Type     { return e.T }
func (e *Ref) Ty() Type     { return e.T }
func (e *Unary) Ty() Type   { return e.T }
func (e *Binary) Ty() Type  { return e.T }
func (e *Ternary) Ty() Type { return e.T }
func (e *In) Ty() Type      { return Type{Kind: Bool} }
func (e *Call) Ty() Type    { return e.T }

// Walk percorre a expressão em pré-ordem.
func Walk(e Expr, f func(Expr)) {
	if e == nil {
		return
	}
	f(e)
	switch x := e.(type) {
	case *Unary:
		Walk(x.X, f)
	case *Binary:
		Walk(x.L, f)
		Walk(x.R, f)
	case *Ternary:
		Walk(x.C, f)
		Walk(x.A, f)
		Walk(x.B, f)
	case *In:
		Walk(x.X, f)
		for i := range x.List {
			Walk(&x.List[i], f)
		}
	case *Call:
		for _, a := range x.Args {
			Walk(a, f)
		}
	}
}

// Refs devolve as referências lidas pela expressão, sem repetição, em ordem.
func Refs(e Expr) []*Ref {
	var out []*Ref
	seen := map[string]bool{}
	Walk(e, func(x Expr) {
		if r, ok := x.(*Ref); ok && !seen[r.NS+"."+r.Name] {
			seen[r.NS+"."+r.Name] = true
			out = append(out, r)
		}
	})
	return out
}

// Assign atribui uma expressão a um alvo.
type Assign struct {
	NS, Name string
	T        Type
	X        Expr
	Line     int
	Col      int
	Path     string // caminho da expressão no documento
}

func (a Assign) Ref() string { return a.NS + "." + a.Name }

// Interval é um intervalo numérico; Lo/Hi nil = infinito.
type Interval struct {
	Lo, Hi       *string
	LoInc, HiInc bool
}

// Cell é uma célula de condição normalizada em conjunto de valores.
type Cell struct {
	Any  bool
	Ivs  []Interval // numéricos, normalizados (ordenados e sem sobreposição)
	Strs []string   // string/enum/bool (bool como "true"/"false"), ordenado
	Text string     // texto original, para mensagens
}

// Row é uma linha de tabela já normalizada.
type Row struct {
	Cells []Cell
	Outs  []Expr
	Line  int
	Col   int
}

// Node é um nó do flow.
type Node struct {
	ID        string
	Type      string // rule | decision_table | expression
	Line      int
	Col       int
	Path      string // flow[i]
	WhenPath  string
	ColPaths  []string // caminho de cada expressão de coluna
	When      Expr
	Then      []Assign
	Else      []Assign
	HasElse   bool
	HitPolicy string
	Cols      []Expr
	Targets   []Field // outputs da tabela (NS/Name/Type)
	Rows      []Row
	Set       []Assign
}

// Program é a política tipada.
type Program struct {
	Product, Version, Description string
	Digest                        string
	File                          string
	Rounding                      string
	OnUnresolved                  string
	Inputs, Vars, Outputs         []Field
	Flow                          []Node
}

// Field busca um campo pelo namespace e nome.
func (p *Program) Field(ns, name string) (Field, bool) {
	var fs []Field
	switch ns {
	case NSInput:
		fs = p.Inputs
	case NSVar:
		fs = p.Vars
	case NSOutput:
		fs = p.Outputs
	}
	for _, f := range fs {
		if f.Name == name {
			return f, true
		}
	}
	return Field{}, false
}

// Writes devolve as referências escritas pelo nó (tabela: todos os outputs).
func (n *Node) Writes() []string {
	var out []string
	add := func(as []Assign) {
		for _, a := range as {
			out = append(out, a.Ref())
		}
	}
	switch n.Type {
	case "rule":
		add(n.Then)
		add(n.Else)
	case "expression":
		add(n.Set)
	case "decision_table":
		for _, t := range n.Targets {
			out = append(out, t.Ref())
		}
	}
	return out
}
