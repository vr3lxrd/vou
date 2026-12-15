package runtime

import (
	"encoding/json"
	"fmt"
)

// TraceEntry registra a execução de um nó (ou um passo de finalização).
type TraceEntry struct {
	ID          string         `json:"id"`
	Type        string         `json:"type"`
	Outcome     string         `json:"outcome"`
	Row         *int           `json:"row,omitempty"`
	Assignments map[string]any `json:"assignments,omitempty"`
	Before      json.Number    `json:"before,omitempty"`
	After       json.Number    `json:"after,omitempty"`
}

// Trace é a lista de entradas em ordem de execução.
type Trace []TraceEntry

// JV converte um decimal no valor JSON exato (json.Number).
func JV(d Dec) json.Number { return json.Number(Fmt(d)) }

// Assigns acumula as atribuições de um nó para o trace.
type Assigns map[string]any

// RuleEntry cria a entrada de um nó rule.
func RuleEntry(id, outcome string, as Assigns) TraceEntry {
	return TraceEntry{ID: id, Type: "rule", Outcome: outcome, Assignments: as}
}

// TableEntry cria a entrada de um nó decision_table (row < 0 = sem linha).
func TableEntry(id string, row int, as Assigns) TraceEntry {
	e := TraceEntry{ID: id, Type: "decision_table", Outcome: "no_match"}
	if row >= 0 {
		e.Outcome = "row"
		e.Row = &row
		e.Assignments = as
	}
	return e
}

// ExprEntry cria a entrada de um nó expression.
func ExprEntry(id string, as Assigns) TraceEntry {
	return TraceEntry{ID: id, Type: "expression", Outcome: "applied", Assignments: as}
}

// DefaultEntry registra um output preenchido com o default.
func DefaultEntry(name string, value any) TraceEntry {
	return TraceEntry{ID: "output." + name, Type: "default", Outcome: "defaulted", Assignments: Assigns{"output." + name: value}}
}

// RoundEntry registra o arredondamento de saída quando o valor muda.
func RoundEntry(name string, before, after Dec) TraceEntry {
	return TraceEntry{ID: "output." + name, Type: "rounding", Outcome: "rounded", Before: JV(before), After: JV(after)}
}

// Códigos de erro de decisão.
const (
	CodeUnresolved = "unresolved"
	CodeEvalError  = "evaluation_error"
	CodeInvalid    = "invalid_input"
)

// DecisionError é o erro devolvido por Decide (mapeado para 422).
type DecisionError struct {
	Code       string   `json:"code"`
	Node       string   `json:"node,omitempty"`
	Message    string   `json:"message,omitempty"`
	Unresolved []string `json:"unresolved,omitempty"`
}

func (e *DecisionError) Error() string {
	switch e.Code {
	case CodeUnresolved:
		return fmt.Sprintf("outputs não resolvidos: %v", e.Unresolved)
	default:
		return fmt.Sprintf("%s no nó %s: %s", e.Code, e.Node, e.Message)
	}
}

// EvalError cria o erro de avaliação do nó.
func EvalError(node string, err error) *DecisionError {
	return &DecisionError{Code: CodeEvalError, Node: node, Message: err.Error()}
}

// UnresolvedError cria o erro de outputs não resolvidos.
func UnresolvedError(names []string) *DecisionError {
	return &DecisionError{Code: CodeUnresolved, Unresolved: names, Message: "outputs não atribuídos ao final do flow"}
}
