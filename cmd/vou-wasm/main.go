//go:build js && wasm

// Comando vou-wasm expõe o compilador e o interpretador do vou ao navegador.
// As funções recebem e devolvem texto/JSON em strings.
package main

import (
	"syscall/js"

	"vou/internal/api"
	"vou/internal/version"
)

func str(args []js.Value, i int) string {
	if i < len(args) {
		return args[i].String()
	}
	return ""
}

// guard converte pânicos em um JSON {"fatal": ...} em vez de derrubar o módulo.
func guard(f func(args []js.Value) string) js.Func {
	return js.FuncOf(func(this js.Value, args []js.Value) (ret any) {
		defer func() {
			if r := recover(); r != nil {
				ret = api.JSON(map[string]any{"fatal": "erro interno do vou"})
			}
		}()
		return f(args)
	})
}

func main() {
	vou := map[string]any{
		"version": guard(func(a []js.Value) string { return version.Version }),
		"check": guard(func(a []js.Value) string {
			return api.JSON(api.Check(str(a, 0), str(a, 1)))
		}),
		"decide": guard(func(a []js.Value) string {
			return api.JSON(api.Decide(str(a, 0), str(a, 1), str(a, 2)))
		}),
		"runTests": guard(func(a []js.Value) string {
			return api.JSON(api.RunTests(str(a, 0), str(a, 1), str(a, 2), str(a, 3)))
		}),
	}
	js.Global().Set("vou", js.ValueOf(vou))
	select {} // mantém o módulo vivo
}
