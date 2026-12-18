GO ?= go
WASM_DIR := editor/src/assets/wasm
GOROOT := $(shell $(GO) env GOROOT)

.PHONY: all build test wasm editor-deps editor-build editor-test editor-e2e site site-deps clean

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

# Site do GitHub Pages: o site em site/dist (servido em /vou/) com o editor
# dentro, em /vou/editor/. Pré-requisito: make site-deps (uma vez).
site-deps: editor-deps
	cd site && npm ci

site: wasm
	cd editor && npx ng build --base-href /vou/editor/
	cd site && npm run build
	rm -rf site/dist/editor
	cp -R editor/dist/editor/browser site/dist/editor
	@echo "site em site/dist: cd site && npm run preview (http://localhost:4310/vou/)"

clean:
	rm -rf bin $(WASM_DIR) site/dist
