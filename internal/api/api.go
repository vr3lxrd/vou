// Package api reúne as operações de alto nível do vou sobre texto em memória
// (check, decide, runTests). É usada pelo módulo WASM do editor e pode ser
// testada nativamente; não contém lógica própria de validação ou execução.
package api

import (
	"encoding/json"

	"vou/internal/compile"
	"vou/internal/diag"
	"vou/internal/ir"
	"vou/internal/runner"
	"vou/internal/testfile"
	"vou/runtime"
)

// Diagnostic é um diagnóstico serializável.
type Diagnostic struct {
	Severity string `json:"severity"` // error | warning
	Code     string `json:"code"`
	Message  string `json:"message"`
	Path     string `json:"path"`
	NodeID   string `json:"nodeId,omitempty"`
	Line     int    `json:"line,omitempty"`
	Column   int    `json:"column,omitempty"`
	File     string `json:"file,omitempty"` // "policy" ou "tests"
}

// Diagnostics converte a lista do compilador.
func Diagnostics(l diag.List, file string) []Diagnostic {
	out := make([]Diagnostic, 0, len(l))
	for _, d := range l {
		sev := "error"
		if d.Sev == diag.Warning {
			sev = "warning"
		}
		code := d.Code
		if code == "" {
			code = "error"
		}
		out = append(out, Diagnostic{Severity: sev, Code: code, Message: d.Msg, Path: d.Path, NodeID: d.Node, Line: d.Line, Column: d.Col, File: file})
	}
	return out
}

func hasError(ds []Diagnostic) bool {
	for _, d := range ds {
		if d.Severity == "error" {
			return true
		}
	}
	return false
}

// CheckResult é a resposta de check.
type CheckResult struct {
	Diagnostics []Diagnostic `json:"diagnostics"`
}

// Check valida a política (yaml ou json) e devolve todos os diagnósticos.
func Check(policyText, format string) CheckResult {
	res := compile.CheckSource("policy."+format, []byte(policyText), format)
	return CheckResult{Diagnostics: Diagnostics(res.Diags, "policy")}
}

// DecideResult é a resposta de decide. Se a política tem erros, Executed é
// falso e só Diagnostics é preenchido.
type DecideResult struct {
	Executed    bool               `json:"executed"`
	Diagnostics []Diagnostic       `json:"diagnostics"`
	Status      int                `json:"status,omitempty"`
	Output      map[string]any     `json:"output,omitempty"`
	Trace       runtime.Trace      `json:"trace,omitempty"`
	Error       *runtime.ErrorBody `json:"error,omitempty"`
	Policy      *runtime.PolicyID  `json:"policy,omitempty"`
}

// Decide executa a política no interpretador do IR.
func Decide(policyText, format, inputJSON string) DecideResult {
	res := compile.CheckSource("policy."+format, []byte(policyText), format)
	ds := Diagnostics(res.Diags, "policy")
	if res.Prog == nil {
		return DecideResult{Diagnostics: ds}
	}
	out := DecideResult{Executed: true, Diagnostics: ds}
	raw, err := runtime.DecodeObject([]byte(inputJSON))
	if err != nil {
		out.Status = 400
		out.Error = &runtime.ErrorBody{Code: runtime.CodeInvalid, Message: err.Error()}
		return out
	}
	status, resp := res.Prog.Service().Process(raw)
	out.Status, out.Output, out.Trace, out.Error, out.Policy = status, resp.Output, resp.Trace, resp.Error, resp.Policy
	return out
}

// CaseResult é o resultado de um caso de teste.
type CaseResult struct {
	Name     string        `json:"name"`
	Passed   bool          `json:"passed"`
	Expected any           `json:"expected"`
	Got      any           `json:"got"`
	Status   int           `json:"status"`
	Trace    runtime.Trace `json:"trace,omitempty"`
}

// TestsResult é a resposta de runTests.
type TestsResult struct {
	Executed    bool         `json:"executed"`
	Diagnostics []Diagnostic `json:"diagnostics"`
	Cases       []CaseResult `json:"cases"`
	Passed      int          `json:"passed"`
	Failed      int          `json:"failed"`
}

// RunTests valida política e testes e executa todos os casos no interpretador.
func RunTests(policyText, policyFormat, testsText, testsFormat string) TestsResult {
	res := compile.CheckSource("policy."+policyFormat, []byte(policyText), policyFormat)
	out := TestsResult{Diagnostics: Diagnostics(res.Diags, "policy"), Cases: []CaseResult{}}
	if res.Prog == nil {
		return out
	}
	suite, tds := testfile.LoadSource("tests."+testsFormat, []byte(testsText), testsFormat, res.Prog)
	out.Diagnostics = append(out.Diagnostics, Diagnostics(tds, "tests")...)
	if suite == nil || hasError(out.Diagnostics) {
		return out
	}
	out.Executed = true
	results := runner.RunInterpreter(res.Prog, suite)
	for i, c := range suite.Cases {
		got, ok := runner.Compare(res.Prog, c, results[i])
		cr := CaseResult{Name: c.Name, Passed: ok, Status: results[i].Status, Trace: results[i].Body.Trace}
		if c.ExpectError != "" {
			cr.Expected = map[string]any{"error": c.ExpectError}
		} else {
			cr.Expected = map[string]any{"output": c.ExpectOutput}
		}
		if results[i].Body.Error != nil {
			cr.Got = map[string]any{"error": results[i].Body.Error}
		} else {
			cr.Got = map[string]any{"output": results[i].Body.Output}
		}
		_ = got
		if ok {
			out.Passed++
		} else {
			out.Failed++
		}
		out.Cases = append(out.Cases, cr)
	}
	return out
}

// JSON serializa qualquer resposta.
func JSON(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return `{"fatal":` + quote(err.Error()) + `}`
	}
	return string(b)
}

func quote(s string) string { b, _ := json.Marshal(s); return string(b) }

var _ = ir.NSInput
