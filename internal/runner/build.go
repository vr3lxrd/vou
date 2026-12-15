// Package runner materializa o módulo gerado, compila e executa os testes.
package runner

import (
	"bytes"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
)

// Workspace é o módulo gerado já compilado.
type Workspace struct {
	Dir        string
	ServerBin  string
	HarnessBin string
}

// Materialize grava os arquivos gerados em dir.
func Materialize(dir string, files map[string][]byte) error {
	paths := make([]string, 0, len(files))
	for p := range files {
		paths = append(paths, p)
	}
	sort.Strings(paths)
	for _, p := range paths {
		full := filepath.Join(dir, filepath.FromSlash(p))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(full, files[p], 0o644); err != nil {
			return err
		}
	}
	return nil
}

func goCmd(dir string, args ...string) error {
	goBin, err := exec.LookPath("go")
	if err != nil {
		return fmt.Errorf("o toolchain Go não foi encontrado no PATH: %w", err)
	}
	cmd := exec.Command(goBin, args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "CGO_ENABLED=0", "GOFLAGS=-mod=mod", "GOWORK=off")
	var out bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &out
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("go %v falhou: %w\n%s", args, err, out.String())
	}
	return nil
}

// Build resolve as dependências (gera go.sum) e compila o servidor e o harness.
func Build(dir string) (*Workspace, error) {
	if err := goCmd(dir, "mod", "tidy"); err != nil {
		return nil, err
	}
	ws := &Workspace{Dir: dir, ServerBin: filepath.Join(dir, "bin", "server"), HarnessBin: filepath.Join(dir, "bin", "harness")}
	if err := goCmd(dir, "build", "-trimpath", "-o", ws.ServerBin, "./cmd/server"); err != nil {
		return nil, err
	}
	if err := goCmd(dir, "build", "-trimpath", "-o", ws.HarnessBin, "./cmd/harness"); err != nil {
		return nil, err
	}
	return ws, nil
}
