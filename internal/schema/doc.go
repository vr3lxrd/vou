// Package schema carrega arquivos de política/testes (YAML ou JSON) e os
// valida contra os JSON Schemas embutidos do vou.
package schema

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"gopkg.in/yaml.v3"
)

// Doc é um documento carregado, com árvore de nós preservando as linhas.
type Doc struct {
	Path   string
	Format string // "yaml" | "json"
	Raw    []byte
	Digest string // sha256:<hex> dos bytes do arquivo
	Root   *yaml.Node
	lines  map[string]int
	cols   map[string]int
}

// FormatByExt devolve o formato pela extensão, ou erro com os aceitos.
func FormatByExt(path string) (string, error) {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".yaml", ".yml":
		return "yaml", nil
	case ".json":
		return "json", nil
	}
	return "", fmt.Errorf("extensão %q não suportada: use .yaml, .yml ou .json", filepath.Ext(path))
}

// ParseError é um erro de sintaxe do arquivo, com a linha quando conhecida.
type ParseError struct {
	Msg  string
	Line int
}

func (e *ParseError) Error() string {
	if e.Line > 0 {
		return fmt.Sprintf("%s (linha %d)", e.Msg, e.Line)
	}
	return e.Msg
}

// ErrLine devolve a linha de um ParseError (0 se não houver).
func ErrLine(err error) int {
	if pe, ok := err.(*ParseError); ok {
		return pe.Line
	}
	return 0
}

// Load lê e faz o parse sintático do arquivo. A extensão define o formato.
func Load(path string) (*Doc, error) {
	format, err := FormatByExt(path)
	if err != nil {
		return nil, err
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return LoadBytes(path, raw, format)
}

var yamlLine = regexp.MustCompile(`line (\d+)`)

// LoadBytes faz o parse de um documento em memória. format é "yaml" ou "json".
func LoadBytes(path string, raw []byte, format string) (*Doc, error) {
	sum := sha256.Sum256(raw)
	d := &Doc{Path: path, Format: format, Raw: raw, Digest: "sha256:" + hex.EncodeToString(sum[:]), lines: map[string]int{}, cols: map[string]int{}}
	switch format {
	case "yaml":
		var n yaml.Node
		if err := yaml.Unmarshal(raw, &n); err != nil {
			pe := &ParseError{Msg: "YAML inválido: " + strings.TrimPrefix(err.Error(), "yaml: ")}
			if m := yamlLine.FindStringSubmatch(err.Error()); m != nil {
				pe.Line, _ = strconv.Atoi(m[1])
			}
			return nil, pe
		}
		if n.Kind == 0 {
			return nil, &ParseError{Msg: "documento vazio"}
		}
		d.Root = n.Content[0]
	case "json":
		n, err := jsonToNode(raw)
		if err != nil {
			pe := &ParseError{Msg: "JSON inválido: " + err.Error()}
			var se *json.SyntaxError
			if errors.As(err, &se) {
				pe.Line = 1 + bytes.Count(raw[:min(int(se.Offset), len(raw))], []byte("\n"))
			} else if errors.Is(err, io.ErrUnexpectedEOF) || err == io.EOF {
				pe.Line = 1 + bytes.Count(raw, []byte("\n"))
			}
			return nil, pe
		}
		d.Root = n
	default:
		return nil, &ParseError{Msg: fmt.Sprintf("formato %q não suportado: use yaml ou json", format)}
	}
	d.indexLines(d.Root, "")
	return d, nil
}

func resolve(n *yaml.Node) *yaml.Node {
	for n != nil && n.Kind == yaml.AliasNode {
		n = n.Alias
	}
	return n
}

func (d *Doc) indexLines(n *yaml.Node, ptr string) {
	n = resolve(n)
	d.lines[ptr], d.cols[ptr] = n.Line, n.Column
	switch n.Kind {
	case yaml.MappingNode:
		for i := 0; i+1 < len(n.Content); i += 2 {
			p := ptr + "/" + escape(n.Content[i].Value)
			d.indexLines(n.Content[i+1], p)
			d.lines[p], d.cols[p] = n.Content[i].Line, n.Content[i].Column
		}
	case yaml.SequenceNode:
		for i, c := range n.Content {
			d.indexLines(c, fmt.Sprintf("%s/%d", ptr, i))
		}
	}
}

func escape(s string) string {
	return strings.NewReplacer("~", "~0", "/", "~1").Replace(s)
}

// LineOf devolve a linha do valor/chave no ponteiro JSON (0 se desconhecida).
func (d *Doc) LineOf(ptr string) int { return d.lines[ptr] }

// ColOf devolve a coluna (a partir de 1) do valor/chave no ponteiro JSON.
func (d *Doc) ColOf(ptr string) int { return d.cols[ptr] }

var jsonNumber = regexp.MustCompile(`^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?$`)

// Generic converte a árvore em valores compatíveis com o validador de JSON
// Schema. Números mantêm o texto original (json.Number).
func (d *Doc) Generic() any { return generic(d.Root) }

func generic(n *yaml.Node) any {
	n = resolve(n)
	switch n.Kind {
	case yaml.MappingNode:
		m := make(map[string]any, len(n.Content)/2)
		for i := 0; i+1 < len(n.Content); i += 2 {
			m[n.Content[i].Value] = generic(n.Content[i+1])
		}
		return m
	case yaml.SequenceNode:
		out := make([]any, len(n.Content))
		for i, c := range n.Content {
			out[i] = generic(c)
		}
		return out
	case yaml.ScalarNode:
		switch n.ShortTag() {
		case "!!null":
			return nil
		case "!!bool":
			var b bool
			if err := n.Decode(&b); err == nil {
				return b
			}
		case "!!int", "!!float":
			if jsonNumber.MatchString(n.Value) {
				return json.Number(n.Value)
			}
			return n.Value
		}
		return n.Value
	}
	return nil
}

// jsonToNode converte JSON em árvore yaml.Node, preservando a ordem das
// chaves, o texto dos números e a linha de cada elemento.
func jsonToNode(raw []byte) (*yaml.Node, error) {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	lineAt := func(off int64) int { return 1 + bytes.Count(raw[:off], []byte("\n")) }
	colAt := func(off int64) int { return int(off) - bytes.LastIndexByte(raw[:off], '\n') }
	var parse func() (*yaml.Node, error)
	parse = func() (*yaml.Node, error) {
		start := dec.InputOffset()
		tok, err := dec.Token()
		if err != nil {
			return nil, err
		}
		// a linha do token: pular espaços iniciais
		off := start
		for off < int64(len(raw)) && strings.ContainsRune(" \t\r\n,:", rune(raw[off])) {
			off++
		}
		line := lineAt(off)
		switch t := tok.(type) {
		case json.Delim:
			if t == '{' {
				n := &yaml.Node{Kind: yaml.MappingNode, Tag: "!!map", Line: line, Column: colAt(off)}
				for dec.More() {
					ko := dec.InputOffset()
					kt, err := dec.Token()
					if err != nil {
						return nil, err
					}
					o := ko
					for o < int64(len(raw)) && strings.ContainsRune(" \t\r\n,", rune(raw[o])) {
						o++
					}
					key := &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: kt.(string), Line: lineAt(o), Column: colAt(o)}
					val, err := parse()
					if err != nil {
						return nil, err
					}
					n.Content = append(n.Content, key, val)
				}
				if _, err := dec.Token(); err != nil {
					return nil, err
				}
				return n, nil
			}
			n := &yaml.Node{Kind: yaml.SequenceNode, Tag: "!!seq", Line: line, Column: colAt(off)}
			for dec.More() {
				v, err := parse()
				if err != nil {
					return nil, err
				}
				n.Content = append(n.Content, v)
			}
			if _, err := dec.Token(); err != nil {
				return nil, err
			}
			return n, nil
		case json.Number:
			tag := "!!int"
			if strings.ContainsAny(string(t), ".eE") {
				tag = "!!float"
			}
			return &yaml.Node{Kind: yaml.ScalarNode, Tag: tag, Value: string(t), Line: line, Column: colAt(off)}, nil
		case string:
			return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!str", Value: t, Line: line, Column: colAt(off)}, nil
		case bool:
			v := "false"
			if t {
				v = "true"
			}
			return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!bool", Value: v, Line: line, Column: colAt(off)}, nil
		case nil:
			return &yaml.Node{Kind: yaml.ScalarNode, Tag: "!!null", Value: "null", Line: line, Column: colAt(off)}, nil
		}
		return nil, fmt.Errorf("token inesperado")
	}
	n, err := parse()
	if err != nil {
		return nil, err
	}
	if _, err := dec.Token(); err != io.EOF {
		return nil, fmt.Errorf("conteúdo após o documento JSON")
	}
	return n, nil
}
