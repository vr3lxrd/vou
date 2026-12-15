// Package policy define o modelo da política e o parse a partir do documento
// já validado pelo JSON Schema, preservando a linha de cada elemento.
package policy

// Scalar é um valor escalar do documento, com o texto original.
type Scalar struct {
	Kind string // "string" | "number" | "bool"
	Text string
	Line int
	Col  int
}

// Field é um input, var ou output declarado.
type Field struct {
	Name        string
	Type        string
	Values      []string
	Required    bool
	Min, Max    *string
	Default     *Scalar
	Scale       *int
	Rounding    string
	Description string
	Line        int
	Col         int
}

// Assign é uma atribuição alvo → expressão.
type Assign struct {
	Target string // "ns.nome"
	Expr   Scalar
	Line   int // linha da chave
	Col    int
}

// Node é um nó do flow.
type Node struct {
	ID        string
	Type      string // rule | decision_table | expression
	Line      int
	Col       int
	When      Scalar
	Then      []Assign
	Else      []Assign
	HasElse   bool
	HitPolicy string
	Inputs    []Scalar
	Outputs   []Assign // só Target é usado
	Rows      []Row
	Set       []Assign
}

// Row é uma linha de decision table: células de condição seguidas de saídas.
type Row struct {
	Cells []Scalar
	Line  int
	Col   int
}

// Policy é o modelo completo.
type Policy struct {
	File         string
	Digest       string
	Product      string
	Version      string
	Description  string
	Inputs       []Field
	Vars         []Field
	Outputs      []Field
	Flow         []Node
	OnUnresolved string
	Rounding     string
}
