package policy

import (
	"strconv"

	"gopkg.in/yaml.v3"

	"vou/internal/diag"
	"vou/internal/schema"
)

// Parse constrói o modelo a partir de um documento que já passou no JSON
// Schema e executa as validações semânticas simples.
func Parse(doc *schema.Doc) (*Policy, diag.List) {
	var ds diag.List
	p := &Policy{File: doc.Path, Digest: doc.Digest}
	root := res(doc.Root)
	for i := 0; i+1 < len(root.Content); i += 2 {
		key, val := root.Content[i].Value, res(root.Content[i+1])
		switch key {
		case "metadata":
			for j := 0; j+1 < len(val.Content); j += 2 {
				v := res(val.Content[j+1]).Value
				switch val.Content[j].Value {
				case "product":
					p.Product = v
				case "version":
					p.Version = v
				case "description":
					p.Description = v
				}
			}
		case "inputs":
			p.Inputs = parseFields(doc.Path, key, val, &ds)
		case "vars":
			p.Vars = parseFields(doc.Path, key, val, &ds)
		case "outputs":
			p.Outputs = parseFields(doc.Path, key, val, &ds)
		case "flow":
			for _, n := range val.Content {
				p.Flow = append(p.Flow, parseNode(res(n)))
			}
		case "on_unresolved":
			p.OnUnresolved = val.Value
		case "rounding":
			p.Rounding = val.Value
		}
	}
	validate(p, &ds)
	return p, ds
}

func res(n *yaml.Node) *yaml.Node {
	for n.Kind == yaml.AliasNode {
		n = n.Alias
	}
	return n
}

func scalarOf(n *yaml.Node) Scalar {
	n = res(n)
	s := Scalar{Text: n.Value, Line: n.Line, Col: n.Column}
	switch n.ShortTag() {
	case "!!int", "!!float":
		s.Kind = "number"
	case "!!bool":
		s.Kind = "bool"
	default:
		s.Kind = "string"
	}
	return s
}

func parseFields(file, section string, m *yaml.Node, ds *diag.List) []Field {
	var out []Field
	seen := map[string]bool{}
	for i := 0; i+1 < len(m.Content); i += 2 {
		name := m.Content[i].Value
		f := Field{Name: name, Line: m.Content[i].Line, Col: m.Content[i].Column, Required: true}
		if seen[name] {
			ds.At(diag.Error, "policy.duplicate_name", file, f.Line, f.Col, "", section+"."+name, "nome duplicado %q", name)
		}
		seen[name] = true
		d := res(m.Content[i+1])
		for j := 0; j+1 < len(d.Content); j += 2 {
			v := res(d.Content[j+1])
			switch d.Content[j].Value {
			case "type":
				f.Type = v.Value
			case "description":
				f.Description = v.Value
			case "values":
				for _, x := range v.Content {
					f.Values = append(f.Values, res(x).Value)
				}
			case "required":
				f.Required = v.Value == "true"
			case "min":
				t := v.Value
				f.Min = &t
			case "max":
				t := v.Value
				f.Max = &t
			case "default":
				s := scalarOf(v)
				f.Default = &s
			case "scale":
				n, _ := strconv.Atoi(v.Value)
				f.Scale = &n
			case "rounding":
				f.Rounding = v.Value
			}
		}
		out = append(out, f)
	}
	return out
}

func parseAssigns(m *yaml.Node) []Assign {
	m = res(m)
	var out []Assign
	for i := 0; i+1 < len(m.Content); i += 2 {
		out = append(out, Assign{Target: m.Content[i].Value, Expr: scalarOf(m.Content[i+1]), Line: m.Content[i].Line, Col: m.Content[i].Column})
	}
	return out
}

func parseNode(n *yaml.Node) Node {
	nd := Node{Line: n.Line, Col: n.Column}
	var outputs []*yaml.Node
	for i := 0; i+1 < len(n.Content); i += 2 {
		v := res(n.Content[i+1])
		switch n.Content[i].Value {
		case "id":
			nd.ID = v.Value
		case "type":
			nd.Type = v.Value
		case "when":
			nd.When = scalarOf(v)
		case "then":
			nd.Then = parseAssigns(v)
		case "else":
			nd.Else = parseAssigns(v)
			nd.HasElse = true
		case "hit_policy":
			nd.HitPolicy = v.Value
		case "inputs":
			for _, x := range v.Content {
				nd.Inputs = append(nd.Inputs, scalarOf(x))
			}
		case "outputs":
			outputs = v.Content
		case "rules":
			for _, r := range v.Content {
				r = res(r)
				row := Row{Line: r.Line, Col: r.Column}
				for _, c := range r.Content {
					row.Cells = append(row.Cells, scalarOf(c))
				}
				nd.Rows = append(nd.Rows, row)
			}
		case "set":
			nd.Set = parseAssigns(v)
		}
	}
	for _, o := range outputs {
		s := scalarOf(o)
		nd.Outputs = append(nd.Outputs, Assign{Target: s.Text, Expr: s, Line: s.Line, Col: s.Col})
	}
	return nd
}
