// Carrega vou.wasm no Node e executa uma lista de chamadas.
// Uso: node wasmrun.js <wasm_exec.js> <vou.wasm> <requests.json>
// requests.json: [{"fn": "check", "args": [...]}] → imprime [resultado JSON, ...]
const fs = require("fs");
const [wasmExec, wasmFile, reqFile] = process.argv.slice(2);
globalThis.require = require;
globalThis.fs = fs;
globalThis.path = require("path");
globalThis.TextEncoder = require("util").TextEncoder;
globalThis.TextDecoder = require("util").TextDecoder;
globalThis.performance ??= require("perf_hooks").performance;
globalThis.crypto ??= require("crypto");
require(wasmExec);
const go = new Go();
WebAssembly.instantiate(fs.readFileSync(wasmFile), go.importObject).then((r) => {
  go.run(r.instance);
  const reqs = JSON.parse(fs.readFileSync(reqFile, "utf8"));
  const out = reqs.map((q) => globalThis.vou[q.fn](...(q.args || [])));
  process.stdout.write(JSON.stringify(out));
  process.exit(0);
});
