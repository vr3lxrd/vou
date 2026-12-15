package analysis

import (
	"vou/internal/expr"
	"vou/internal/ir"
)

func cellsIntersect(a, b ir.Cell) bool {
	if a.Any || b.Any {
		return true
	}
	if len(a.Ivs) > 0 || len(b.Ivs) > 0 {
		return expr.IntervalsIntersect(a.Ivs, b.Ivs)
	}
	for _, x := range a.Strs {
		for _, y := range b.Strs {
			if x == y {
				return true
			}
		}
	}
	return false
}

// cellSubset diz se o conjunto de a está contido no de b.
func cellSubset(a, b ir.Cell) bool {
	if b.Any {
		return true
	}
	if a.Any {
		return false
	}
	if len(a.Ivs) > 0 || len(b.Ivs) > 0 {
		return expr.IntervalsSubset(a.Ivs, b.Ivs)
	}
	for _, x := range a.Strs {
		found := false
		for _, y := range b.Strs {
			found = found || x == y
		}
		if !found {
			return false
		}
	}
	return true
}

func rowsIntersect(x, y ir.Row) bool {
	for c := range x.Cells {
		if !cellsIntersect(x.Cells[c], y.Cells[c]) {
			return false
		}
	}
	return true
}

// rowSubset: x ⊆ y em todas as colunas (x nunca é alcançada se y vem antes).
func rowSubset(x, y ir.Row) bool {
	for c := range x.Cells {
		if !cellSubset(x.Cells[c], y.Cells[c]) {
			return false
		}
	}
	return true
}
