package runtime

import "embed"

// Source contém o código deste pacote. O compilador o copia para o módulo
// gerado, de modo que o build não depende da localização do repositório.
//
//go:embed *.go
var Source embed.FS
