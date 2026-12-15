// Comando vou: compilador de políticas de decisão.
package main

import (
	"fmt"
	"os"

	"vou/internal/version"
)

// Códigos de saída.
const (
	exitOK         = 0
	exitPolicy     = 1 // política/testes inválidos ou teste falhando
	exitUsage      = 2
	exitInternal   = 3 // divergência interna do compilador
	exitEnvironmnt = 4 // go build, docker etc.
)

const usage = `vou - compilador de políticas de decisão

Uso:
  vou check <policy>                                valida e faz a análise estática
  vou test  <policy> [--tests <arquivo>]            check + compila e roda os testes no binário gerado
  vou build <policy> [--tests <arquivo>] -o <dir>   test + publica o binário em <dir> se tudo passar
  vou image <policy> [--tests <arquivo>] [-o <dir>] build + imagem de container

A política e os testes podem ser YAML (.yaml/.yml) ou JSON (.json).
`

func main() {
	os.Exit(run(os.Args[1:]))
}

func run(args []string) int {
	if len(args) == 0 || args[0] == "-h" || args[0] == "--help" || args[0] == "help" {
		fmt.Fprint(os.Stderr, usage)
		if len(args) == 0 {
			return exitUsage
		}
		return exitOK
	}
	if args[0] == "version" || args[0] == "--version" {
		fmt.Println(version.Version)
		return exitOK
	}
	cmd, rest := args[0], args[1:]
	switch cmd {
	case "check", "test", "build", "image":
		opts, err := parseOpts(cmd, rest)
		if err != nil {
			fmt.Fprintf(os.Stderr, "erro: %v\n\n%s", err, usage)
			return exitUsage
		}
		return execute(cmd, opts)
	}
	fmt.Fprintf(os.Stderr, "comando desconhecido %q\n\n%s", cmd, usage)
	return exitUsage
}

type opts struct {
	Policy string
	Tests  string
	Out    string
}

// parseOpts aceita flags antes ou depois do argumento posicional.
func parseOpts(cmd string, args []string) (opts, error) {
	var o opts
	for i := 0; i < len(args); i++ {
		a := args[i]
		next := func() (string, error) {
			if i+1 >= len(args) {
				return "", fmt.Errorf("%s exige um valor", a)
			}
			i++
			return args[i], nil
		}
		switch {
		case a == "--tests":
			v, err := next()
			if err != nil {
				return o, err
			}
			o.Tests = v
		case a == "-o" || a == "--out":
			v, err := next()
			if err != nil {
				return o, err
			}
			o.Out = v
		case len(a) > 8 && a[:8] == "--tests=":
			o.Tests = a[8:]
		case len(a) > 0 && a[0] == '-':
			return o, fmt.Errorf("flag desconhecida %q", a)
		default:
			if o.Policy != "" {
				return o, fmt.Errorf("argumento inesperado %q", a)
			}
			o.Policy = a
		}
	}
	if o.Policy == "" {
		return o, fmt.Errorf("informe o arquivo de política")
	}
	if cmd == "build" && o.Out == "" {
		return o, fmt.Errorf("build exige -o <dir>")
	}
	if (cmd == "check") && o.Tests != "" {
		return o, fmt.Errorf("check não usa --tests")
	}
	return o, nil
}
