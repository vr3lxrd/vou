package runner

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"

	"vou/internal/ir"
	"vou/internal/testfile"
	"vou/runtime"
)

// Failure é um caso que não produziu o esperado.
type Failure struct {
	Case     string
	Expected string
	Got      string
	Trace    string
}

// Divergence é um caso em que o binário e o interpretador discordam.
type Divergence struct {
	Case        string
	Binary      string
	Interpreter string
}

// Report resume a execução dos testes.
type Report struct {
	Total, Passed, Failed int
	Failures              []Failure
	Divergences           []Divergence
}

// OK indica que todos os casos passaram e não houve divergência interna.
func (r *Report) OK() bool { return r.Failed == 0 && len(r.Divergences) == 0 }

func (r *Report) String() string {
	var sb strings.Builder
	for _, d := range r.Divergences {
		fmt.Fprintf(&sb, "DIVERGÊNCIA INTERNA DO COMPILADOR no caso %q:\n  binário:       %s\n  interpretador: %s\n", d.Case, d.Binary, d.Interpreter)
	}
	for _, f := range r.Failures {
		fmt.Fprintf(&sb, "FALHOU %q:\n  esperado: %s\n  obtido:   %s\n  trace:    %s\n", f.Case, f.Expected, f.Got, f.Trace)
	}
	fmt.Fprintf(&sb, "%d passed, %d failed", r.Passed, r.Failed)
	if n := len(r.Divergences); n > 0 {
		fmt.Fprintf(&sb, ", %d divergência(s) interna(s)", n)
	}
	return sb.String()
}

// RunHarness executa os casos no binário harness.
func RunHarness(bin string, suite *testfile.Suite) ([]runtime.HarnessResult, error) {
	cases := make([]runtime.HarnessCase, len(suite.Cases))
	for i, c := range suite.Cases {
		cases[i] = runtime.HarnessCase{Name: c.Name, Input: c.Input}
	}
	in, err := json.Marshal(cases)
	if err != nil {
		return nil, err
	}
	cmd := exec.Command(bin)
	cmd.Stdin = bytes.NewReader(in)
	var out, errb bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &errb
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("harness falhou: %w\n%s", err, errb.String())
	}
	dec := json.NewDecoder(&out)
	dec.UseNumber()
	var res []runtime.HarnessResult
	if err := dec.Decode(&res); err != nil {
		return nil, fmt.Errorf("saída do harness inválida: %w", err)
	}
	if len(res) != len(cases) {
		return nil, fmt.Errorf("harness devolveu %d resultados para %d casos", len(res), len(cases))
	}
	return res, nil
}

// RunInterpreter executa os mesmos casos no interpretador do IR.
func RunInterpreter(prog *ir.Program, suite *testfile.Suite) []runtime.HarnessResult {
	svc := prog.Service()
	res := make([]runtime.HarnessResult, len(suite.Cases))
	for i, c := range suite.Cases {
		st, body := svc.Process(c.Input)
		res[i] = runtime.HarnessResult{Name: c.Name, Status: st, Body: body}
	}
	return res
}

func canon(r runtime.HarnessResult) string {
	b, _ := json.Marshal(r)
	return string(b)
}

// RunTests executa a suíte no binário e no interpretador, compara cada caso
// com o esperado e o binário com o interpretador.
func RunTests(prog *ir.Program, suite *testfile.Suite, harnessBin string) (*Report, error) {
	bin, err := RunHarness(harnessBin, suite)
	if err != nil {
		return nil, err
	}
	interp := RunInterpreter(prog, suite)
	rep := &Report{Total: len(suite.Cases)}
	for i, c := range suite.Cases {
		if cb, ci := canon(bin[i]), canon(interp[i]); cb != ci {
			rep.Divergences = append(rep.Divergences, Divergence{Case: c.Name, Binary: cb, Interpreter: ci})
		}
		if msg, ok := Compare(prog, c, bin[i]); ok {
			rep.Passed++
		} else {
			rep.Failed++
			tr, _ := json.Marshal(bin[i].Body.Trace)
			rep.Failures = append(rep.Failures, Failure{Case: c.Name, Expected: expectedText(c), Got: msg, Trace: string(tr)})
		}
	}
	return rep, nil
}

func expectedText(c testfile.Case) string {
	if c.ExpectError != "" {
		return "error " + c.ExpectError
	}
	b, _ := json.Marshal(c.ExpectOutput)
	return string(b)
}

// Compare aplica as regras de comparação do spec policy-tests. Em caso de
// falha devolve a descrição do que foi obtido.
func Compare(prog *ir.Program, c testfile.Case, got runtime.HarnessResult) (string, bool) {
	if c.ExpectError != "" {
		if got.Status == 422 && got.Body.Error != nil && got.Body.Error.Code == c.ExpectError {
			return "", true
		}
		return describe(got), false
	}
	if got.Status != 200 {
		return describe(got), false
	}
	for _, name := range runtime.SortedKeys(c.ExpectOutput) {
		f, _ := prog.Field(ir.NSOutput, name)
		want, have := c.ExpectOutput[name], got.Body.Output[name]
		if !equalValue(f.Type, want, have) {
			b, _ := json.Marshal(got.Body.Output)
			return string(b), false
		}
	}
	return "", true
}

func describe(r runtime.HarnessResult) string {
	b, _ := json.Marshal(r.Body)
	return fmt.Sprintf("status %d %s", r.Status, b)
}

func equalValue(t ir.Type, want, have any) bool {
	if t.IsNumeric() {
		w, ok1 := want.(json.Number)
		h, ok2 := have.(json.Number)
		if !ok1 || !ok2 {
			return false
		}
		wd, e1 := runtime.ParseDec(w.String())
		hd, e2 := runtime.ParseDec(h.String())
		return e1 == nil && e2 == nil && wd.Cmp(&hd) == 0
	}
	return want == have
}
