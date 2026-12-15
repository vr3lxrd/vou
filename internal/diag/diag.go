// Package diag define os diagnósticos (erros e avisos) reportados pelo compilador.
package diag

import (
	"fmt"
	"sort"
	"strings"
)

type Severity int

const (
	Error Severity = iota
	Warning
)

type Diag struct {
	Sev  Severity
	Code string // código estável do diagnóstico, ex.: "flow.out_of_order"
	File string
	Line int    // 0 = desconhecida
	Col  int    // 0 = desconhecida
	Node string // id do nó, quando houver
	Path string // caminho no documento, ex.: flow[2].rules[4][1]
	Msg  string
}

func (d Diag) String() string {
	var sb strings.Builder
	sb.WriteString(d.File)
	if d.Line > 0 {
		fmt.Fprintf(&sb, ":%d", d.Line)
	}
	if d.Sev == Warning {
		sb.WriteString(": aviso: ")
	} else {
		sb.WriteString(": erro: ")
	}
	if d.Node != "" {
		fmt.Fprintf(&sb, "[nó %s] ", d.Node)
	}
	if d.Path != "" {
		fmt.Fprintf(&sb, "%s: ", d.Path)
	}
	sb.WriteString(d.Msg)
	return sb.String()
}

// List é uma coleção de diagnósticos.
type List []Diag

func (l *List) Add(d Diag) { *l = append(*l, d) }

func (l *List) Errorf(file string, line int, node, format string, args ...any) {
	*l = append(*l, Diag{Sev: Error, File: file, Line: line, Node: node, Msg: fmt.Sprintf(format, args...)})
}

func (l *List) Warnf(file string, line int, node, format string, args ...any) {
	*l = append(*l, Diag{Sev: Warning, File: file, Line: line, Node: node, Msg: fmt.Sprintf(format, args...)})
}

// At adiciona um diagnóstico com código, posição e caminho.
func (l *List) At(sev Severity, code, file string, line, col int, node, path, format string, args ...any) {
	*l = append(*l, Diag{Sev: sev, Code: code, File: file, Line: line, Col: col, Node: node, Path: path, Msg: fmt.Sprintf(format, args...)})
}

func (l List) HasErrors() bool {
	for _, d := range l {
		if d.Sev == Error {
			return true
		}
	}
	return false
}

// Sort ordena por linha, preservando a ordem de inserção entre iguais.
func (l List) Sort() {
	sort.SliceStable(l, func(i, j int) bool { return l[i].Line < l[j].Line })
}

func (l List) String() string {
	parts := make([]string, len(l))
	for i, d := range l {
		parts[i] = d.String()
	}
	return strings.Join(parts, "\n")
}
