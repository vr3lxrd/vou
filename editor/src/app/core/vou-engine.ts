import { Injectable, signal } from '@angular/core';
import { parse } from 'lossless-json';
import { CaseResult, DecideResult, Diagnostic, TestsResult, TraceEntry } from './models';
import { Format } from './doc-store';

export class EngineTimeoutError extends Error {
  constructor(readonly fn: string, readonly ms: number) {
    super(`A chamada a ${fn} passou de ${ms / 1000}s e foi cancelada (o Worker foi reiniciado).`);
  }
}

interface Pending {
  resolve: (v: string) => void;
  reject: (e: unknown) => void;
  timer?: ReturnType<typeof setTimeout>;
}

export const ENGINE_TIMEOUT_MS = 5000;

// Os números do WASM chegam como texto (para preservar decimais exatos); os
// campos que são inteiros de protocolo voltam a ser números aqui.
function normDiags(ds: Diagnostic[]): Diagnostic[] {
  for (const d of ds) {
    if (d.line !== undefined) d.line = Number(d.line);
    if (d.column !== undefined) d.column = Number(d.column);
  }
  return ds;
}

function normTrace(tr?: TraceEntry[]) {
  for (const t of tr ?? []) if (t.row !== undefined) t.row = Number(t.row);
}

/** Interpreta a resposta do WASM mantendo os números como texto exato. */
export function parseExact<T>(json: string): T {
  return parse(json, null, (n: string) => n) as T;
}

/**
 * Cliente do vou.wasm, que roda num Web Worker. Protocolo: `{id, fn, args}` →
 * `{id, ok, result | error}`. Chamadas com mais de 5s reiniciam o Worker.
 */
@Injectable({ providedIn: 'root' })
export class VouEngine {
  readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  readonly version = signal('');
  timeoutMs = ENGINE_TIMEOUT_MS;

  private worker?: Worker;
  private ready?: Promise<void>;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  constructor() {
    if (typeof Worker !== 'undefined') this.start();
  }

  private start() {
    this.status.set('loading');
    const worker = new Worker(new URL('assets/vou-worker.js', document.baseURI));
    this.worker = worker;
    this.ready = new Promise<void>((resolve, reject) => {
      worker.onmessage = (ev: MessageEvent) => {
        const m = ev.data;
        if (m.ready === true) {
          this.status.set('ready');
          resolve();
          worker.onmessage = (e2: MessageEvent) => this.onMessage(e2.data);
          this.raw('version', []).then((v) => this.version.set(v));
        } else if (m.ready === false) {
          this.status.set('error');
          reject(new Error('Falha ao carregar o vou.wasm: ' + m.error));
        }
      };
      worker.onerror = (e) => {
        this.status.set('error');
        reject(new Error('Erro no Worker: ' + e.message));
      };
    });
    this.ready.catch(() => undefined);
  }

  private onMessage(m: { id: number; ok: boolean; result?: string; error?: string }) {
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    clearTimeout(p.timer);
    if (m.ok) p.resolve(m.result as string);
    else p.reject(new Error(m.error));
  }

  private async raw(fn: string, args: string[]): Promise<string> {
    if (!this.worker) this.start();
    await this.ready;
    const worker = this.worker!;
    return new Promise<string>((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => this.timeout(fn), this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      worker.postMessage({ id, fn, args });
    });
  }

  /** Go/WASM não tem cancelamento cooperativo: encerra e recria o Worker. */
  private timeout(fn: string) {
    const err = new EngineTimeoutError(fn, this.timeoutMs);
    this.worker?.terminate();
    this.worker = undefined;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(err);
    }
    this.pending.clear();
    this.start();
  }

  async check(policy: string, format: Format): Promise<Diagnostic[]> {
    const r = parseExact<{ diagnostics: Diagnostic[] }>(await this.raw('check', [policy, format]));
    return normDiags(r.diagnostics ?? []);
  }

  async decide(policy: string, format: Format, input: string): Promise<DecideResult> {
    const r = parseExact<DecideResult>(await this.raw('decide', [policy, format, input]));
    r.diagnostics = normDiags(r.diagnostics ?? []);
    if (r.status !== undefined) r.status = Number(r.status);
    normTrace(r.trace);
    return r;
  }

  async runTests(policy: string, pf: Format, tests: string, tf: Format): Promise<TestsResult> {
    const r = parseExact<TestsResult>(await this.raw('runTests', [policy, pf, tests, tf]));
    r.cases = (r.cases ?? []) as CaseResult[];
    r.diagnostics = normDiags(r.diagnostics ?? []);
    r.passed = Number(r.passed);
    r.failed = Number(r.failed);
    for (const c of r.cases) {
      c.status = Number(c.status);
      normTrace(c.trace);
    }
    return r;
  }

  /** Só para testes e2e: simula uma chamada que não termina. */
  async hang(): Promise<never> {
    return this.raw('__hang__', []) as Promise<never>;
  }
}
