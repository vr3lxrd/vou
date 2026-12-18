import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Dialogs } from './dialogs';
import { Scalar } from 'yaml';
import { DocParseError, DocStore, Format, Path, scalarFromText } from './doc-store';
import { FileFormatError, FileService, FileSystemFileHandleLike, OpenedFile } from './file.service';
import { CaseResult, ContractField, DecideResult, Diagnostic, FieldType, Ns, TestsResult, TraceEntry } from './models';
import { parsePath } from './path';
import { EngineTimeoutError, VouEngine } from './vou-engine';
import { renameRef } from '../shared/cel/tokenizer';
import { FormValues, inputJson } from '../shared/input-form';

export type Section = 'contracts' | 'flow' | 'tests' | 'source' | 'syntax';

const INSPECTOR_KEY = 'vou.inspectorOpen';

export const CHECK_DEBOUNCE_MS = 300;

export type TestsStatus = { kind: 'none' } | { kind: 'blocked' } | { kind: 'running' } | { kind: 'done'; passed: number; total: number };

/** Um caso de teste visto a partir de um nó do flow. */
export interface NodeCase {
  name: string;
  passed: boolean;
  /** Linha casada (0-based), em decision tables. */
  row?: number;
  /** Outputs divergentes, nos casos reprovados. */
  diffs: { key: string; expected: string; got: string }[];
}

function normDecimal(v: string): string {
  return /^-?\d+\.\d+$/.test(v) ? v.replace(/0+$/, '').replace(/\.$/, '') : v;
}

/** Outputs esperados que o caso reprovado não obteve como esperado. */
export function caseDiffs(c: CaseResult): NodeCase['diffs'] {
  const exp = c.expected.output ?? {};
  const got = c.got.output ?? {};
  const show = (v: unknown) => (v === undefined ? '—' : typeof v === 'string' ? v : JSON.stringify(v));
  const out: NodeCase['diffs'] = [];
  for (const k of Object.keys(exp)) {
    const e = show(exp[k]);
    const g = show(got[k]);
    // 0.1200 e 0.12 são iguais: compara decimais sem zeros à direita
    if (normDecimal(e) !== normDecimal(g)) out.push({ key: k, expected: e, got: g });
  }
  if (!out.length && c.expected.error !== undefined) out.push({ key: 'erro', expected: c.expected.error, got: c.got.error?.code ?? show(got) });
  return out;
}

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
  /** Caso selecionado na seção Testes. */
  readonly selectedCase = signal(0);

  // --- painéis ---------------------------------------------------------------
  /** Inspector de simulação aberto (lembrado entre sessões). */
  readonly inspectorOpen = signal(localStorage.getItem(INSPECTOR_KEY) !== 'false');
  /** Painel de problemas (recolhível; fechado por padrão). */
  readonly problemsOpen = signal(false);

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

  // --- simulação ao vivo ---------------------------------------------------
  /** Valores do formulário de simulação (texto exato; mantidos entre seções). */
  readonly simInput = signal<FormValues>({});
  /** Resultado da última simulação válida para o documento e o input atuais. */
  readonly simResult = signal<DecideResult | null>(null);
  readonly simRunning = signal(false);
  private simSeq = 0;
  private simTimer?: ReturnType<typeof setTimeout>;
  /** Inputs obrigatórios ainda sem valor: enquanto houver, `decide` não roda. */
  readonly simMissing = computed(() => {
    const v = this.simInput();
    return this.contract()
      .filter((f) => f.ns === 'input' && f.required && f.default === undefined)
      .filter((f) => v[f.name] === undefined || v[f.name] === '')
      .map((f) => f.name);
  });
  /** Violações de input da última simulação, por campo. */
  readonly simViolations = computed<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const x of this.simResult()?.error?.violations ?? []) out[x.field] = x.message;
    return out;
  });
  /** Caminho destacado no editor: recalculado a cada simulação; vazio com erros de check. */
  readonly highlight = computed<TraceEntry[] | null>(() => {
    if (this.errorCount() > 0) return null;
    return this.simResult()?.trace ?? null;
  });

  // --- testes ao vivo --------------------------------------------------------
  /** Resultado do último `runTests` válido para a política e os testes atuais. */
  readonly testsResult = signal<TestsResult | null>(null);
  readonly testsRunning = signal(false);
  private testsSeq = 0;
  private testsTimer?: ReturnType<typeof setTimeout>;
  /** Estado mostrado no badge de testes. */
  readonly testsStatus = computed<TestsStatus>(() => {
    if (!this.tests.loaded()) return { kind: 'none' };
    if (this.errorCount() > 0) return { kind: 'blocked' };
    const r = this.testsResult();
    if (!r) return { kind: 'running' };
    return { kind: 'done', passed: r.passed, total: r.passed + r.failed };
  });
  /** Casos de teste que passaram por cada nó (trace com outcome diferente de skipped). */
  readonly casesByNode = computed(() => {
    const m = new Map<string, NodeCase[]>();
    for (const c of this.testsResult()?.cases ?? []) {
      for (const t of c.trace ?? []) {
        if (t.type === 'default' || t.type === 'rounding' || t.outcome === 'skipped') continue;
        const l = m.get(t.id) ?? [];
        if (l.some((x) => x.name === c.name)) continue;
        l.push({ name: c.name, passed: c.passed, row: t.type === 'decision_table' && t.outcome !== 'no_match' ? t.row : undefined, diffs: c.passed ? [] : caseDiffs(c) });
        m.set(t.id, l);
      }
    }
    return m;
  });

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
    effect(() => localStorage.setItem(INSPECTOR_KEY, String(this.inspectorOpen())));
    // arquivo de testes mudou: roda os testes de novo
    effect(() => {
      if (!this.tests.loaded()) return;
      this.tests.text();
      untracked(() => this.scheduleTests());
    });
    // input da simulação mudou: roda de novo (o check da política já está em dia)
    effect(() => {
      this.simInput();
      untracked(() => this.scheduleSim());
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
        void this.runSim().then(() => this.runTestsLive());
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
    } else {
      // inputs, vars, outputs e metadados ficam todos na seção Contrato
      this.section.set('contracts');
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
    this.simSeq++;
    this.simInput.set({});
    this.simResult.set(null);
    this.testsSeq++;
    this.testsResult.set(null);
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
      this.testsResult.set(null);
      this.selectedCase.set(0);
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
  private scheduleSim() {
    clearTimeout(this.simTimer);
    if (!this.policy.loaded()) return;
    this.simTimer = setTimeout(() => {
      // com o check pendente, a cadeia do check chama runSim ao terminar
      if (!this.checking()) void this.runSim();
    }, CHECK_DEBOUNCE_MS);
  }

  /**
   * Executa `decide` com a política e o input atuais. Respostas de execuções
   * antigas são descartadas (`simSeq`). Não roda com erros de check nem com
   * inputs obrigatórios faltando.
   */
  async runSim(): Promise<DecideResult | null> {
    const seq = ++this.simSeq;
    if (!this.policy.loaded() || this.errorCount() > 0 || this.simMissing().length > 0) {
      if (this.simMissing().length > 0) this.simResult.set(null);
      this.simRunning.set(false);
      return null;
    }
    this.simRunning.set(true);
    try {
      const input = inputJson(this.contract().filter((f) => f.ns === 'input'), this.simInput());
      const r = await this.engine.decide(this.policy.text(), this.policy.format(), input);
      if (seq !== this.simSeq) return null;
      this.simResult.set(r);
      if (r.diagnostics?.length) this.diagnostics.set(r.diagnostics);
      return r;
    } catch (e) {
      if (seq === this.simSeq) this.engineError.set(e instanceof EngineTimeoutError ? e.message : 'Falha no motor: ' + (e as Error).message);
      return null;
    } finally {
      if (seq === this.simSeq) this.simRunning.set(false);
    }
  }

  /** "Simular agora": valida sem debounce e simula. */
  async simulateNow(): Promise<DecideResult | null> {
    clearTimeout(this.simTimer);
    await this.checkNow();
    return this.runSim();
  }

  private scheduleTests() {
    clearTimeout(this.testsTimer);
    this.testsTimer = setTimeout(() => {
      if (!this.checking()) void this.runTestsLive();
    }, CHECK_DEBOUNCE_MS);
  }

  /**
   * Executa `runTests` com a política e os testes atuais. Não roda sem arquivo
   * de testes nem com erros de check; respostas antigas são descartadas.
   */
  async runTestsLive(): Promise<TestsResult | null> {
    const seq = ++this.testsSeq;
    if (!this.policy.loaded() || !this.tests.loaded() || this.errorCount() > 0) {
      this.testsRunning.set(false);
      return null;
    }
    this.testsRunning.set(true);
    try {
      const r = await this.engine.runTests(this.policy.text(), this.policy.format(), this.tests.text(), this.tests.format());
      if (seq !== this.testsSeq) return null;
      this.testsResult.set(r);
      return r;
    } catch (e) {
      if (seq === this.testsSeq) this.engineError.set(e instanceof EngineTimeoutError ? e.message : 'Falha no motor: ' + (e as Error).message);
      return null;
    } finally {
      if (seq === this.testsSeq) this.testsRunning.set(false);
    }
  }

  /** "Rodar testes": valida sem debounce e roda, ignorando o debounce. */
  async runTests(): Promise<TestsResult | null> {
    clearTimeout(this.testsTimer);
    await this.checkNow();
    return this.runTestsLive();
  }

  /** Cria um caso de teste a partir da última simulação. */
  async saveSimAsCase() {
    const r = this.simResult();
    if (!r?.executed) return;
    if (!this.tests.loaded()) {
      this.notifyError('Crie ou abra um arquivo de testes primeiro (seção Testes).');
      this.section.set('tests');
      return;
    }
    const existing = (this.tests.view()['cases'] as { name: string }[] | undefined)?.map((c) => c.name) ?? [];
    const name = await this.dialogs.prompt({
      title: 'Salvar simulação como caso',
      label: 'Nome do caso',
      ok: 'Salvar',
      validate: (v) => (!v.trim() ? 'o nome é obrigatório' : existing.includes(v.trim()) ? 'já existe um caso com este nome' : null),
    });
    if (name === undefined) return;
    const input: Record<string, Scalar | string | boolean> = {};
    for (const f of this.contract().filter((f) => f.ns === 'input')) {
      const v = this.simInput()[f.name];
      if (v === undefined || v === '') continue;
      input[f.name] = f.type === 'bool' ? v === true || v === 'true' : f.type === 'int' || f.type === 'decimal' ? scalarFromText(String(v)) : String(v);
    }
    let expect: Record<string, unknown>;
    if (r.status === 200 && r.output) {
      const out: Record<string, unknown> = {};
      for (const f of this.contract().filter((c) => c.ns === 'output')) {
        const v = r.output[f.name];
        if (v === undefined) continue;
        out[f.name] = f.type === 'int' || f.type === 'decimal' ? scalarFromText(String(v)) : v;
      }
      expect = { output: out };
    } else if (r.status === 422 && r.error) {
      expect = { error: r.error.code };
    } else {
      this.notifyError('Só simulações com resultado (200) ou erro 422 viram casos de teste.');
      return;
    }
    const path: Path = ['cases'];
    this.tests.insert(path, { name: name.trim(), input, expect });
    this.notify(`Caso "${name.trim()}" adicionado aos testes.`);
  }

  /** Abre a seção Testes com o caso indicado selecionado. */
  openCase(name: string) {
    const i = ((this.tests.view()['cases'] as { name?: string }[] | undefined) ?? []).findIndex((c) => c?.name === name);
    if (i >= 0) this.selectedCase.set(i);
    this.section.set('tests');
  }

  /** Abre a seção Testes no primeiro caso reprovado. */
  openFirstFailing() {
    const f = this.testsResult()?.cases.find((c) => !c.passed);
    if (f) this.openCase(f.name);
    else this.section.set('tests');
  }

  asFileError(e: unknown): e is FileFormatError {
    return e instanceof FileFormatError;
  }
}
