GO ?= go
WASM_DIR := editor/src/assets/wasm
GOROOT := $(shell $(GO) env GOROOT)

.PHONY: all build test wasm editor-deps editor-build editor-test editor-e2e clean

all: build

build:
	$(GO) build -o bin/vou ./cmd/vou

test:
	$(GO) test ./...

# Compila o módulo WASM e copia o wasm_exec.js da MESMA versão do Go.
wasm:
	mkdir -p $(WASM_DIR)
	GOOS=js GOARCH=wasm $(GO) build -trimpath -ldflags="-s -w" -o $(WASM_DIR)/vou.wasm ./cmd/vou-wasm
	cp "$(GOROOT)/lib/wasm/wasm_exec.js" $(WASM_DIR)/wasm_exec.js
	@echo "vou.wasm: $$(wc -c < $(WASM_DIR)/vou.wasm) bytes ($(shell $(GO) version))"

editor-deps:
	cd editor && npm ci

editor-build: wasm
	cd editor && npm run build

editor-test: wasm
	cd editor && npm test

editor-e2e: wasm
	cd editor && npm run e2e

clean:
	rm -rf bin $(WASM_DIR)
