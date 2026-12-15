// Package analysis implementa a análise estática sobre o IR: atribuição
// definida (com erro específico de dependência fora de ordem) e análise de
// decision tables (sobreposição e linhas inalcançáveis).
package analysis

import (
	"fmt"
	"strings"

	"vou/internal/diag"
	"vou/internal/ir"
)

type set map[string]bool

func (s set) clone() set {
	c := make(set, len(s))
	for k := range s {
		c[k] = true
	}
	return c
}

func intersect(a, b set) set {
	out := set{}
	for k := range a {
		if b[k] {
			out[k] = true
		}
	}
	return out
}

// Analyze roda todas as análises.
func Analyze(p *ir.Program) diag.List {
	var ds diag.List
	a := &analyzer{p: p, ds: &ds}
	a.definiteAssignment()
	a.tables()
	ds.Sort()
	return ds
}

type analyzer struct {
	p  *ir.Program
	ds *diag.List
}

// writtenLater devolve o id do primeiro nó posterior a i que escreve name.
func (a *analyzer) writtenLater(i int, name string) (string, bool) {
	for j := i + 1; j < len(a.p.Flow); j++ {
		for _, w := range a.p.Flow[j].Writes() {
			if w == name {
				return a.p.Flow[j].ID, true
			}
		}
	}
	return "", false
}

func (a *analyzer) checkReads(i int, n *ir.Node, line, col int, path string, e ir.Expr, defined set) {
	for _, r := range ir.Refs(e) {
		name := r.NS + "." + r.Name
		if r.NS == ir.NSInput || defined[name] {
			continue
		}
		if later, ok := a.writtenLater(i, name); ok {
			a.ds.At(diag.Error, "flow.out_of_order", a.p.File, line, col, n.ID, path, "dependência fora de ordem: %s lê %s, que só é atribuída pelo nó posterior %s", n.ID, name, later)
			continue
		}
		a.ds.At(diag.Error, "flow.unassigned", a.p.File, line, col, n.ID, path, "%s pode ser lida sem estar atribuída: nenhum nó anterior a atribui em todos os caminhos e ela não declara default", name)
	}
}

// applyAssigns analisa atribuições sequenciais e devolve o conjunto resultante.
func (a *analyzer) applyAssigns(i int, n *ir.Node, as []ir.Assign, defined set) set {
	cur := defined.clone()
	for _, as := range as {
		a.checkReads(i, n, as.Line, as.Col, as.Path, as.X, cur)
		cur[as.Ref()] = true
	}
	return cur
}

func (a *analyzer) definiteAssignment() {
	defined := set{}
	for _, f := range a.p.Vars {
		if f.Default != nil {
			defined[f.Ref()] = true
		}
	}
	for _, f := range a.p.Outputs {
		if f.Default != nil {
			defined[f.Ref()] = true
		}
	}
	for i := range a.p.Flow {
		n := &a.p.Flow[i]
		switch n.Type {
		case "rule":
			if n.When != nil {
				a.checkReads(i, n, n.Line, n.Col, n.WhenPath, n.When, defined)
			}
			dThen := a.applyAssigns(i, n, n.Then, defined)
			if n.HasElse {
				dElse := a.applyAssigns(i, n, n.Else, defined)
				defined = intersect(dThen, dElse)
			}
		case "expression":
			defined = a.applyAssigns(i, n, n.Set, defined)
		case "decision_table":
			for ci, c := range n.Cols {
				a.checkReads(i, n, n.Line, n.Col, n.ColPaths[ci], c, defined)
			}
			catchAll := false
			for ri, r := range n.Rows {
				for oi, o := range r.Outs {
					a.checkReads(i, n, r.Line, r.Col, fmt.Sprintf("%s.rules[%d][%d]", n.Path, ri, len(n.Cols)+oi), o, defined)
				}
				all := true
				for _, c := range r.Cells {
					all = all && c.Any
				}
				catchAll = catchAll || all
			}
			if catchAll {
				defined = defined.clone()
				for _, t := range n.Targets {
					defined[t.Ref()] = true
				}
			}
		}
	}
}

func (a *analyzer) tables() {
	for i := range a.p.Flow {
		n := &a.p.Flow[i]
		if n.Type != "decision_table" {
			continue
		}
		reported := 0
		for j := range n.Rows {
			for k := 0; k < j; k++ {
				switch n.HitPolicy {
				case "unique":
					if rowsIntersect(n.Rows[k], n.Rows[j]) {
						reported++
						if reported <= 50 {
							a.ds.At(diag.Error, "table.overlap", a.p.File, n.Rows[j].Line, n.Rows[j].Col, n.ID, fmt.Sprintf("%s.rules[%d]", n.Path, j),
								"hit_policy unique: as linhas %d e %d se sobrepõem (%s)", k, j, describe(n.Rows[k], n.Rows[j]))
						}
					}
				case "first":
					if rowSubset(n.Rows[j], n.Rows[k]) {
						a.ds.At(diag.Warning, "table.unreachable", a.p.File, n.Rows[j].Line, n.Rows[j].Col, n.ID, fmt.Sprintf("%s.rules[%d]", n.Path, j),
							"linha %d inalcançável: totalmente coberta pela linha %d", j, k)
						break
					}
				}
			}
		}
		if reported > 50 {
			a.ds.At(diag.Error, "table.overlap", a.p.File, n.Line, n.Col, n.ID, n.Path, "... e mais %d sobreposições", reported-50)
		}
	}
}

func describe(x, y ir.Row) string {
	var parts []string
	for c := range x.Cells {
		parts = append(parts, fmt.Sprintf("col %d: %q e %q", c, x.Cells[c].Text, y.Cells[c].Text))
	}
	return strings.Join(parts, "; ")
}
