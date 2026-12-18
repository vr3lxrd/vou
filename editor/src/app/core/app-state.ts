import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Dialogs } from './dialogs';
import { DocParseError, DocStore, Format, Path } from './doc-store';
import { FileFormatError, FileService, FileSystemFileHandleLike, OpenedFile } from './file.service';
import { ContractField, DecideResult, Diagnostic, FieldType, Ns, TestsResult, TraceEntry } from './models';
import { parsePath } from './path';
import { EngineTimeoutError, VouEngine } from './vou-engine';
import { renameRef } from '../shared/cel/tokenizer';

export type Section = 'meta' | 'contracts' | 'flow' | 'tests' | 'source' | 'syntax';

export const CHECK_DEBOUNCE_MS = 300;

/** Texto de uma política nova mínima: passa no `check` sem erros. */
export function newPolicyText(product: string, version: string, format: Format): string {
  const obj = {
    apiVersion: 'vou/v1',
    kind: 'Policy',
    metadata: { product, version },
    rounding: 'half_up',
    on_unresolved: 'default',
    inputs: { valor: { type: 'decimal' } },
    outputs: { resultado: { type: 'decimal', default: 0 } },
    flow: [{ id: 'calculo', type: 'expression', set: { 'output.resultado': 'input.valor' } }],
  };
  if (format === 'json') return JSON.stringify(obj, null, 2) + '\n';
  return (
    `apiVersion: vou/v1\nkind: Policy\nmetadata:\n  product: ${product}\n  version: ${/^[\d.]+$/.test(version) ? JSON.stringify(version) : version}\n` +
    `rounding: half_up\non_unresolved: default\ninputs:\n  valor: {type: decimal}\noutputs:\n  resultado: {type: decimal, default: 0}\n` +
    `flow:\n  - id: calculo\n    type: expression\n    set:\n      output.resultado: input.valor\n`
  );
}

export function newTestsText(product: string, version: string, format: Format): string {
  if (format === 'json') return JSON.stringify({ policy: { product, version }, cases: [] }, null, 2) + '\n';
  return `policy:\n  product: ${product}\n  version: ${JSON.stringify(version)}\ncases: []\n`;
}

@Injectable({ providedIn: 'root' })
export class AppState {
  readonly policy = new DocStore();
  readonly tests = new DocStore();
  readonly engine = inject(VouEngine);
  private readonly files = inject(FileService);
  private readonly dialogs = new Dialogs(inject(MatDialog));
  private readonly snack = inject(MatSnackBar);

  private policyHandle?: FileSystemFileHandleLike;
  private testsHandle?: FileSystemFileHandleLike;

  // --- navegação -----------------------------------------------------------
  readonly section = signal<Section>('flow');
  readonly selectedNode = signal(0);
  /** Pedido de foco (caminho no documento); `n` força reação a pedidos repetidos. */
  readonly focus = signal<{ path: Path; n: number } | null>(null);
  private focusSeq = 0;
  readonly bottomTab = signal<'validation' | 'simulator'>('validation');

  // --- validação ao vivo ---------------------------------------------------
  readonly diagnostics = signal<Diagnostic[]>([]);
  readonly checking = signal(false);
  readonly engineError = signal('');
  readonly errorCount = computed(() => this.diagnostics().filter((d) => d.severity === 'error').length);
  readonly warningCount = computed(() => this.diagnostics().filter((d) => d.severity === 'warning').length);
  /** Diagnósticos indexados pelo caminho exato. */
  readonly diagByPath = computed(() => {
    const m = new Map<string, Diagnostic[]>();
    for (const d of this.diagnostics()) {
      const l = m.get(d.path) ?? [];
      l.push(d);
      m.set(d.path, l);
    }
    return m;
  });
  private checkSeq = 0;
  private checkTimer?: ReturnType<typeof setTimeout>;

  // --- contrato ------------------------------------------------------------
  readonly contract = computed<ContractField[]>(() => {
    const v = this.policy.view();
    const out: ContractField[] = [];
    for (const [ns, key] of [['input', 'inputs'], ['var', 'vars'], ['output', 'outputs']] as [Ns, string][]) {
      const sec = (v[key] ?? {}) as Record<string, Record<string, unknown>>;
      for (const [name, f] of Object.entries(sec ?? {})) {
        out.push({
          ns,
          name,
          type: ((f?.['type'] as FieldType) ?? 'string') as FieldType,
          values: (f?.['values'] as string[] | undefined) ?? undefined,
          required: f?.['required'] !== false,
          default: f?.['default'] === undefined ? undefined : String(f['default']),
        });
      }
    }
    return out;
  });

  // --- simulação -----------------------------------------------------------
  readonly sim = signal<{ result: DecideResult; version: number; input: string } | null>(null);
  /** Trace destacado: some quando o documento muda depois da simulação. */
  readonly highlight = computed<TraceEntry[] | null>(() => {
    const s = this.sim();
    return s && s.version === this.policy.version() && s.result.trace ? s.result.trace : null;
  });
  readonly testRun = signal<{ result: TestsResult; version: number } | null>(null);

  // --- testes: vínculo com a política -------------------------------------
  readonly testsMismatch = computed(() => {
    if (!this.tests.loaded() || !this.policy.loaded()) return null;
    const p = this.policy.view()['metadata'] as Record<string, unknown> | undefined;
    const t = this.tests.view()['policy'] as Record<string, unknown> | undefined;
    const pp = `${p?.['product']}@${p?.['version']}`;
    const tt = `${t?.['product']}@${t?.['version']}`;
    return pp === tt ? null : { policy: pp, tests: tt };
  });

  constructor() {
    effect(() => {
      if (!this.policy.loaded()) return;
      const text = this.policy.text();
      const fmt = this.policy.format();
      untracked(() => this.scheduleCheck(text, fmt));
    });
    window.addEventListener('beforeunload', (e) => {
      if (this.policy.dirty() || this.tests.dirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  // --- check ---------------------------------------------------------------
  private scheduleCheck(text: string, fmt: Format) {
    clearTimeout(this.checkTimer);
    this.checking.set(true);
    const seq = ++this.checkSeq;
    this.checkTimer = setTimeout(async () => {
      try {
        const ds = await this.engine.check(text, fmt);
        if (seq !== this.checkSeq) return;
        this.diagnostics.set(ds);
        this.engineError.set('');
      } catch (e) {
        if (seq !== this.checkSeq) return;
        this.engineError.set(e instanceof EngineTimeoutError ? e.message : 'Falha no motor: ' + (e as Error).message);
      } finally {
        if (seq === this.checkSeq) this.checking.set(false);
      }
    }, CHECK_DEBOUNCE_MS);
  }

  /** Executa o check agora, sem debounce (usado antes de simular/salvar). */
  async checkNow(): Promise<Diagnostic[]> {
    clearTimeout(this.checkTimer);
    const seq = ++this.checkSeq;
    const ds = await this.engine.check(this.policy.text(), this.policy.format());
    if (seq === this.checkSeq) {
      this.diagnostics.set(ds);
      this.checking.set(false);
    }
    return ds;
  }

  // --- navegação ------------------------------------------------------------
  navigateTo(pathStr: string, file: 'policy' | 'tests' = 'policy') {
    const path = parsePath(pathStr);
    if (file === 'tests' || path[0] === 'cases') {
      this.section.set('tests');
      this.requestFocus(path);
      return;
    }
    const head = path[0];
    if (head === 'flow' && typeof path[1] === 'number') {
      this.section.set('flow');
      this.selectedNode.set(path[1]);
    } else if (head === 'inputs' || head === 'vars' || head === 'outputs') {
      this.section.set('contracts');
    } else {
      this.section.set('meta');
    }
    this.requestFocus(path);
  }

  requestFocus(path: Path) {
    this.focus.set({ path, n: ++this.focusSeq });
  }

  // --- arquivos ----------------------------------------------------------------
  private async confirmDiscard(what: string): Promise<boolean> {
    if (!this.policy.dirty() && !this.tests.dirty()) return true;
    return this.dialogs.confirm({
      title: 'Descartar alterações?',
      message: `Há alterações não salvas. ${what} vai descartá-las.`,
      ok: 'Descartar',
    });
  }

  private loadInto(store: DocStore, f: OpenedFile): boolean {
    try {
      store.load(f.text, f.format, f.name);
      return true;
    } catch (e) {
      const line = e instanceof DocParseError && e.line ? ` (linha ${e.line})` : '';
      this.notifyError(`Não foi possível abrir "${f.name}": ${(e as Error).message}${line}`);
      return false;
    }
  }

  notifyError(msg: string) {
    this.snack.open(msg, 'Fechar', { duration: 10000, panelClass: 'vou-snack-error' });
  }

  notify(msg: string) {
    this.snack.open(msg, undefined, { duration: 3000 });
  }

  private afterPolicyLoaded() {
    this.diagnostics.set([]);
    this.sim.set(null);
    this.testRun.set(null);
    this.selectedNode.set(0);
    this.section.set('flow');
  }

  async newPolicy() {
    if (!(await this.confirmDiscard('Criar uma nova política'))) return;
    const r = await this.dialogs.newPolicy();
    if (!r) return;
    this.policyHandle = undefined;
    this.policy.load(newPolicyText(r.product, r.version, r.format), r.format, `policy.${r.format}`);
    this.policy.dirty.set(true);
    this.afterPolicyLoaded();
  }

  async openPolicy() {
    if (!(await this.confirmDiscard('Abrir outro arquivo'))) return;
    let f: OpenedFile | null;
    try {
      f = await this.files.open();
    } catch (e) {
      this.notifyError((e as Error).message);
      return;
    }
    if (!f) return;
    if (this.loadInto(this.policy, f)) {
      this.policyHandle = f.handle;
      this.afterPolicyLoaded();
    }
  }

  async savePolicy() {
    if (!this.policy.loaded()) return;
    const errs = (await this.checkNow()).filter((d) => d.severity === 'error').length;
    if (errs > 0) {
      const ok = await this.dialogs.confirm({
        title: 'Salvar com erros?',
        message: `A política tem ${errs} erro(s) de validação. Deseja salvar mesmo assim?`,
        ok: 'Salvar mesmo assim',
      });
      if (!ok) return;
    }
    await this.write(this.policy, 'policy', (h) => (this.policyHandle = h), this.policyHandle);
  }

  private async write(store: DocStore, kind: string, keep: (h?: FileSystemFileHandleLike) => void, handle?: FileSystemFileHandleLike) {
    const name = store.fileName() || `${kind}.${store.format()}`;
    try {
      const h = await this.files.save(name, store.text(), handle);
      if (h) keep(h);
      store.markSaved(h?.name ?? name);
      this.notify(`Salvo: ${h?.name ?? name}`);
    } catch (e) {
      this.notifyError('Falha ao salvar: ' + (e as Error).message);
    }
  }

  async newTests() {
    if (!this.policy.loaded()) return;
    const m = this.policy.view()['metadata'] as Record<string, string>;
    this.testsHandle = undefined;
    const fmt = this.policy.format();
    this.tests.load(newTestsText(m['product'], m['version'], fmt), fmt, `${(this.policy.fileName() || 'policy').replace(/\.[^.]+$/, '')}.tests.${fmt}`);
    this.tests.dirty.set(true);
    this.section.set('tests');
  }

  async openTests() {
    let f: OpenedFile | null;
    try {
      f = await this.files.open();
    } catch (e) {
      this.notifyError((e as Error).message);
      return;
    }
    if (!f) return;
    if (this.tests.dirty() && !(await this.dialogs.confirm({ title: 'Descartar testes?', message: 'O arquivo de testes atual tem alterações não salvas.', ok: 'Descartar' }))) return;
    if (this.loadInto(this.tests, f)) {
      this.testsHandle = f.handle;
      this.testRun.set(null);
      this.section.set('tests');
    }
  }

  async saveTests() {
    if (!this.tests.loaded()) return;
    await this.write(this.tests, 'policy.tests', (h) => (this.testsHandle = h), this.testsHandle);
  }

  /** Alinha product/version do arquivo de testes com a política. */
  syncTestsVersion() {
    const m = this.policy.view()['metadata'] as Record<string, string>;
    this.tests.setText(['policy', 'product'], m['product'], true);
    this.tests.setText(['policy', 'version'], m['version'], true);
  }

  // --- rename ------------------------------------------------------------------
  /** Renomeia uma variável do contrato e todas as referências a ela. */
  renameVariable(ns: Ns, oldName: string, newName: string) {
    const section = ns === 'input' ? 'inputs' : ns === 'var' ? 'vars' : 'outputs';
    const oldRef = `${ns}.${oldName}`;
    const newRef = `${ns}.${newName}`;
    this.policy.mapStrings(['flow'], (s) => renameRef(s, oldRef, newRef), ['id', 'description', 'type', 'hit_policy']);
    this.policy.renameKey([section], oldName, newName);
    if (this.tests.loaded() && ns !== 'var') {
      const n = this.tests.length(['cases']);
      for (let i = 0; i < n; i++) {
        const base: Path = ns === 'input' ? ['cases', i, 'input'] : ['cases', i, 'expect', 'output'];
        this.tests.renameKey(base, oldName, newName);
      }
    }
  }

  // --- simulação / testes ------------------------------------------------------
  async simulate(input: string): Promise<DecideResult | null> {
    try {
      const r = await this.engine.decide(this.policy.text(), this.policy.format(), input);
      this.sim.set({ result: r, version: this.policy.version(), input });
      if (r.diagnostics?.length) this.diagnostics.set(r.diagnostics);
      return r;
    } catch (e) {
      this.engineError.set(e instanceof EngineTimeoutError ? e.message : 'Falha no motor: ' + (e as Error).message);
      return null;
    }
  }

  async runTests(): Promise<TestsResult | null> {
    try {
      const r = await this.engine.runTests(this.policy.text(), this.policy.format(), this.tests.text(), this.tests.format());
      this.testRun.set({ result: r, version: this.tests.version() });
      return r;
    } catch (e) {
      this.engineError.set(e instanceof EngineTimeoutError ? e.message : 'Falha no motor: ' + (e as Error).message);
      return null;
    }
  }

  asFileError(e: unknown): e is FileFormatError {
    return e instanceof FileFormatError;
  }
}
