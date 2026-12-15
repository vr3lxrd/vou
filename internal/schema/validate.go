package schema

import (
	"bytes"
	"fmt"
	"strconv"
	"strings"
	"sync"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/santhosh-tekuri/jsonschema/v6/kind"
	"golang.org/x/text/language"
	"golang.org/x/text/message"

	"vou/internal/diag"
	vschema "vou/schema"
)

var (
	mu       sync.Mutex
	compiled = map[string]*jsonschema.Schema{}
)

func compile(name string, src []byte) (*jsonschema.Schema, error) {
	mu.Lock()
	defer mu.Unlock()
	if s, ok := compiled[name]; ok {
		return s, nil
	}
	doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(src))
	if err != nil {
		return nil, err
	}
	c := jsonschema.NewCompiler()
	url := "vou://" + name
	if err := c.AddResource(url, doc); err != nil {
		return nil, err
	}
	s, err := c.Compile(url)
	if err != nil {
		return nil, err
	}
	compiled[name] = s
	return s, nil
}

// ValidatePolicy valida o documento contra schema/policy.v1.json.
func (d *Doc) ValidatePolicy() diag.List { return d.validate("policy.v1.json", vschema.PolicyV1) }

// ValidateTests valida o documento contra schema/tests.v1.json.
func (d *Doc) ValidateTests() diag.List { return d.validate("tests.v1.json", vschema.TestsV1) }

func (d *Doc) validate(name string, src []byte) diag.List {
	var out diag.List
	s, err := compile(name, src)
	if err != nil {
		out.Errorf(d.Path, 0, "", "schema interno inválido: %v", err)
		return out
	}
	err = s.Validate(d.Generic())
	if err == nil {
		return nil
	}
	verr, ok := err.(*jsonschema.ValidationError)
	if !ok {
		out.Errorf(d.Path, 0, "", "falha de validação: %v", err)
		return out
	}
	p := message.NewPrinter(language.English)
	seen := map[string]bool{}
	var walk func(e *jsonschema.ValidationError)
	walk = func(e *jsonschema.ValidationError) {
		switch k := e.ErrorKind.(type) {
		case *kind.Group, *kind.Schema, *kind.Reference, *kind.AllOf, *kind.AnyOf:
			for _, c := range e.Causes {
				walk(c)
			}
			return
		case *kind.OneOf:
			d.emit(&out, seen, "schema.one_of", e.InstanceLocation, "", "exatamente uma das alternativas deve ser satisfeita")
			return
		case *kind.AdditionalProperties:
			for _, prop := range k.Properties {
				d.emit(&out, seen, "schema.unknown_field", e.InstanceLocation, prop, "campo desconhecido")
			}
			return
		case *kind.Required:
			for _, prop := range k.Missing {
				d.emit(&out, seen, "schema.required", e.InstanceLocation, "", fmt.Sprintf("campo obrigatório ausente: %q", prop))
			}
			return
		case *kind.FalseSchema:
			d.emit(&out, seen, "schema.not_allowed", e.InstanceLocation, "", "campo não permitido para este tipo de nó")
			return
		}
		if len(e.Causes) > 0 {
			for _, c := range e.Causes {
				walk(c)
			}
			return
		}
		d.emit(&out, seen, schemaCode(e.ErrorKind), e.InstanceLocation, "", e.ErrorKind.LocalizedString(p))
	}
	walk(verr)
	return out
}

func schemaCode(k jsonschema.ErrorKind) string {
	switch k.(type) {
	case *kind.Type:
		return "schema.type"
	case *kind.Enum, *kind.Const:
		return "schema.enum"
	case *kind.MinItems, *kind.MinProperties:
		return "schema.min_items"
	}
	return "schema.invalid"
}

func (d *Doc) emit(out *diag.List, seen map[string]bool, code string, loc []string, extra, msg string) {
	segs := append([]string{}, loc...)
	if extra != "" {
		segs = append(segs, extra)
	}
	ptr := ""
	for _, s := range segs {
		ptr += "/" + escape(s)
	}
	key := ptr + "|" + msg
	if seen[key] {
		return
	}
	seen[key] = true
	line, col := d.LineOf(ptr), d.ColOf(ptr)
	if line == 0 {
		line, col = d.LineOf(pointerOf(loc)), d.ColOf(pointerOf(loc))
	}
	out.Add(diag.Diag{Sev: diag.Error, Code: code, File: d.Path, Line: line, Col: col, Node: d.flowNodeID(loc), Path: Dotted(segs), Msg: msg})
}

func pointerOf(loc []string) string {
	p := ""
	for _, s := range loc {
		p += "/" + escape(s)
	}
	return p
}

// Dotted formata um caminho como flow[2].rules[4][1]; chaves com ponto ou
// caracteres especiais viram ["chave"].
func Dotted(segs []string) string {
	var sb strings.Builder
	for i, s := range segs {
		isIdx := s != "" && strings.Trim(s, "0123456789") == ""
		switch {
		case isIdx:
			sb.WriteString("[" + s + "]")
		case strings.ContainsAny(s, ".- /"):
			sb.WriteString("[" + strconv.Quote(s) + "]")
		case i == 0:
			sb.WriteString(s)
		default:
			sb.WriteString("." + s)
		}
	}
	return sb.String()
}

// flowNodeID devolve o id do nó de flow que contém o caminho, se houver.
func (d *Doc) flowNodeID(loc []string) string {
	if len(loc) < 2 || loc[0] != "flow" {
		return ""
	}
	root := resolve(d.Root)
	for i := 0; i+1 < len(root.Content); i += 2 {
		if root.Content[i].Value != "flow" {
			continue
		}
		seq := resolve(root.Content[i+1])
		var idx int
		if _, err := fmt.Sscanf(loc[1], "%d", &idx); err != nil || seq.Kind != 0 && (idx >= len(seq.Content)) {
			return ""
		}
		n := resolve(seq.Content[idx])
		for j := 0; j+1 < len(n.Content); j += 2 {
			if n.Content[j].Value == "id" {
				return n.Content[j+1].Value
			}
		}
	}
	return ""
}
