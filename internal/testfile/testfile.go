// Package testfile localiza, carrega e valida o arquivo de testes de uma política.
package testfile

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"vou/internal/diag"
	"vou/internal/ir"
	"vou/internal/schema"
	"vou/runtime"
)

// Case é um caso de teste.
type Case struct {
	Name         string
	Line         int
	Input        map[string]any // valores JSON (json.Number para números)
	ExpectOutput map[string]any // nil se o caso espera erro
	ExpectError  string
}

// Suite é o arquivo de testes carregado.
type Suite struct {
	File    string
	Digest  string
	Product string
	Version string
	Cases   []Case
}

var extensions = []string{".yaml", ".yml", ".json"}

// Locate encontra o arquivo de testes: o explícito, ou pela convenção
// <nome>.tests.(yaml|yml|json) ao lado da política.
func Locate(policyPath, explicit string) (string, error) {
	if explicit != "" {
		if _, err := os.Stat(explicit); err != nil {
			return "", fmt.Errorf("arquivo de testes %q não encontrado", explicit)
		}
		return explicit, nil
	}
	dir := filepath.Dir(policyPath)
	base := strings.TrimSuffix(filepath.Base(policyPath), filepath.Ext(policyPath))
	var found, searched []string
	for _, ext := range extensions {
		p := filepath.Join(dir, base+".tests"+ext)
		searched = append(searched, p)
		if _, err := os.Stat(p); err == nil {
			found = append(found, p)
		}
	}
	switch len(found) {
	case 0:
		return "", fmt.Errorf("o arquivo de testes é obrigatório e não foi encontrado; procurado em: %s (ou use --tests <arquivo>)",
			strings.Join(searched, ", "))
	case 1:
		return found[0], nil
	}
	return "", fmt.Errorf("arquivo de testes ambíguo: %s; use --tests <arquivo> para escolher", strings.Join(found, ", "))
}

// Load carrega o arquivo, valida contra o schema, vincula à política por
// product/version e valida cada caso contra o contrato.
func Load(path string, prog *ir.Program) (*Suite, diag.List) {
	doc, err := schema.Load(path)
	if err != nil {
		var ds diag.List
		ds.At(diag.Error, "file.parse", path, schema.ErrLine(err), 0, "", "", "%v", err)
		return nil, ds
	}
	return LoadDoc(doc, prog)
}

// LoadSource carrega os testes de um texto em memória.
func LoadSource(name string, src []byte, format string, prog *ir.Program) (*Suite, diag.List) {
	doc, err := schema.LoadBytes(name, src, format)
	if err != nil {
		var ds diag.List
		ds.At(diag.Error, "file.parse", name, schema.ErrLine(err), 0, "", "", "%v", err)
		return nil, ds
	}
	return LoadDoc(doc, prog)
}

// LoadDoc valida o documento de testes contra o schema e a política.
func LoadDoc(doc *schema.Doc, prog *ir.Program) (*Suite, diag.List) {
	var ds diag.List
	path := doc.Path
	if sd := doc.ValidateTests(); len(sd) > 0 {
		return nil, sd
	}
	root := doc.Generic().(map[string]any)
	pol := root["policy"].(map[string]any)
	s := &Suite{File: path, Digest: doc.Digest, Product: pol["product"].(string), Version: pol["version"].(string)}

	if s.Product != prog.Product || s.Version != prog.Version {
		ds.At(diag.Error, "tests.version_mismatch", path, doc.LineOf("/policy"), doc.ColOf("/policy"), "", "policy",
			"os testes são de %s@%s, mas a política é %s@%s", s.Product, s.Version, prog.Product, prog.Version)
		return nil, ds
	}
	inSpecs := ir.Specs(prog.Inputs)
	outSpecs := map[string]runtime.FieldSpec{}
	for _, f := range ir.Specs(prog.Outputs) {
		outSpecs[f.Name] = f
	}
	names := map[string]int{}
	for i, raw := range root["cases"].([]any) {
		cm := raw.(map[string]any)
		line := doc.LineOf(fmt.Sprintf("/cases/%d", i))
		c := Case{Name: cm["name"].(string), Line: line, Input: cm["input"].(map[string]any)}
		if first, dup := names[c.Name]; dup {
			ds.At(diag.Error, "tests.duplicate_name", path, line, doc.ColOf(fmt.Sprintf("/cases/%d", i)), "", fmt.Sprintf("cases[%d].name", i), "nome de caso duplicado %q (já usado na linha %d)", c.Name, first)
		}
		names[c.Name] = line
		exp := cm["expect"].(map[string]any)
		if e, ok := exp["error"]; ok {
			c.ExpectError = e.(string)
		}
		if o, ok := exp["output"]; ok {
			c.ExpectOutput = o.(map[string]any)
		}
		// o input precisa respeitar o contrato: caso com input inválido não é teste de decisão
		_, vs := runtime.Coerce(inSpecs, c.Input)
		for _, v := range vs {
			ds.At(diag.Error, "tests.input", path, line, doc.ColOf(fmt.Sprintf("/cases/%d", i)), "", fmt.Sprintf("cases[%d].input", i), "caso %q: input %s: %s", c.Name, v.Field, v.Message)
		}
		for _, k := range runtime.SortedKeys(c.ExpectOutput) {
			spec, ok := outSpecs[k]
			if !ok {
				ds.At(diag.Error, "tests.unknown_output", path, line, doc.ColOf(fmt.Sprintf("/cases/%d", i)), "", fmt.Sprintf("cases[%d].expect.output", i), "caso %q: expect.output referencia o output não declarado %q", c.Name, k)
				continue
			}
			if _, err := runtime.CoerceValue(spec, c.ExpectOutput[k]); err != nil {
				ds.At(diag.Error, "tests.output_type", path, line, doc.ColOf(fmt.Sprintf("/cases/%d", i)), "", fmt.Sprintf("cases[%d].expect.output.%s", i, k), "caso %q: expect.output.%s: %v", c.Name, k, err)
			}
		}
		s.Cases = append(s.Cases, c)
	}
	if ds.HasErrors() {
		return nil, ds
	}
	return s, ds
}
