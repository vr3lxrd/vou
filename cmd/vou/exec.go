package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"

	"vou/internal/codegen"
	"vou/internal/compile"
	"vou/internal/ir"
	"vou/internal/runner"
	"vou/internal/testfile"
)

func stderrf(format string, args ...any) { fmt.Fprintf(os.Stderr, format, args...) }

func execute(cmd string, o opts) int {
	res := compile.Check(o.Policy)
	if len(res.Diags) > 0 {
		fmt.Fprintln(os.Stderr, res.Diags)
	}
	if res.Prog == nil {
		return exitPolicy
	}
	prog := res.Prog
	if cmd == "check" {
		fmt.Printf("%s: ok (%s@%s, %d nós)\n", o.Policy, prog.Product, prog.Version, len(prog.Flow))
		return exitOK
	}

	testsPath, err := testfile.Locate(o.Policy, o.Tests)
	if err != nil {
		stderrf("%s: erro: %v\n", o.Policy, err)
		return exitPolicy
	}
	suite, tds := testfile.Load(testsPath, prog)
	if len(tds) > 0 {
		fmt.Fprintln(os.Stderr, tds)
	}
	if suite == nil {
		return exitPolicy
	}

	files, err := codegen.Generate(prog)
	if err != nil {
		stderrf("erro de geração de código: %v\n", err)
		return exitEnvironmnt
	}
	work, err := os.MkdirTemp("", "vou-build-")
	if err != nil {
		stderrf("erro: %v\n", err)
		return exitEnvironmnt
	}
	defer os.RemoveAll(work)
	if err := runner.Materialize(work, files); err != nil {
		stderrf("erro: %v\n", err)
		return exitEnvironmnt
	}
	ws, err := runner.Build(work)
	if err != nil {
		stderrf("erro ao compilar o código gerado: %v\n", err)
		return exitEnvironmnt
	}
	rep, err := runner.RunTests(prog, suite, ws.HarnessBin)
	if err != nil {
		stderrf("erro ao executar os testes: %v\n", err)
		return exitEnvironmnt
	}
	if rep.OK() {
		fmt.Printf("%s\n", rep)
	} else {
		fmt.Fprintf(os.Stderr, "%s\n", rep)
	}
	switch {
	case len(rep.Divergences) > 0:
		return exitInternal
	case rep.Failed > 0:
		return exitPolicy
	}
	if cmd == "test" {
		return exitOK
	}

	out := o.Out
	if out == "" { // image sem -o
		out = filepath.Join("build", prog.Product)
	}
	if err := publish(out, ws, prog, suite); err != nil {
		stderrf("erro ao publicar: %v\n", err)
		return exitEnvironmnt
	}
	fmt.Printf("publicado em %s\n", out)
	if cmd == "build" {
		return exitOK
	}
	return buildImage(out, prog, suite)
}

// publish copia o binário e o código-fonte gerado para dir. Só é chamado
// depois de todos os testes passarem.
func publish(dir string, ws *runner.Workspace, prog *ir.Program, suite *testfile.Suite) error {
	src := filepath.Join(dir, "src")
	if err := os.RemoveAll(src); err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	err := filepath.Walk(ws.Dir, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, _ := filepath.Rel(ws.Dir, path)
		if rel == "bin" {
			return filepath.SkipDir
		}
		dst := filepath.Join(src, rel)
		if info.IsDir() {
			return os.MkdirAll(dst, 0o755)
		}
		return copyFile(path, dst, 0o644)
	})
	if err != nil {
		return err
	}
	if err := copyFile(ws.ServerBin, filepath.Join(dir, "vou-"+prog.Product), 0o755); err != nil {
		return err
	}
	manifest, _ := json.MarshalIndent(map[string]string{
		"product": prog.Product, "version": prog.Version,
		"policy_digest": prog.Digest, "tests_digest": suite.Digest,
	}, "", "  ")
	return os.WriteFile(filepath.Join(dir, "manifest.json"), append(manifest, '\n'), 0o644)
}

func copyFile(from, to string, mode os.FileMode) error {
	if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
		return err
	}
	in, err := os.Open(from)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(to, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, mode)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

// buildImage executa o docker build sobre o código publicado em dir/src.
func buildImage(dir string, prog *ir.Program, suite *testfile.Suite) int {
	docker, err := exec.LookPath("docker")
	if err != nil {
		stderrf("erro: docker não encontrado no PATH\n")
		return exitEnvironmnt
	}
	tag := fmt.Sprintf("vou-%s:%s", prog.Product, prog.Version)
	c := exec.Command(docker, "build", "-t", tag,
		"--label", "vou.policy.digest="+prog.Digest,
		"--label", "vou.tests.digest="+suite.Digest,
		filepath.Join(dir, "src"))
	c.Stdout, c.Stderr = os.Stdout, os.Stderr
	if err := c.Run(); err != nil {
		stderrf("erro: docker build falhou: %v\n", err)
		return exitEnvironmnt
	}
	fmt.Printf("imagem %s criada\n", tag)
	return exitOK
}
