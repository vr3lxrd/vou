// Web Worker que carrega o vou.wasm e atende chamadas {id, fn, args}.
// Resposta: {id, ok: true, result: <string JSON>} | {id, ok: false, error}.
importScripts('wasm/wasm_exec.js');

const ready = (async () => {
  const go = new Go();
  const url = new URL('wasm/vou.wasm', self.location.href).href;
  let instance;
  try {
    ({ instance } = await WebAssembly.instantiateStreaming(fetch(url), go.importObject));
  } catch (e) {
    const buf = await (await fetch(url)).arrayBuffer();
    ({ instance } = await WebAssembly.instantiate(buf, go.importObject));
  }
  go.run(instance); // não resolve: o módulo fica vivo atendendo chamadas
  return true;
})();

ready.then(
  () => self.postMessage({ ready: true }),
  (e) => self.postMessage({ ready: false, error: String(e) }),
);

self.onmessage = async (ev) => {
  const { id, fn, args } = ev.data;
  try {
    await ready;
    if (fn === '__hang__') { const t = Date.now(); while (Date.now() - t < 30000); } // só para testes e2e do timeout
    const result = self.vou[fn](...(args || []));
    self.postMessage({ id, ok: true, result });
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e) });
  }
};
