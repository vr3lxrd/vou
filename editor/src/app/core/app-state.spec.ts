import { TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { AppState, CHECK_DEBOUNCE_MS } from './app-state';
import { DecideResult, Diagnostic, TestsResult } from './models';
import { VouEngine } from './vou-engine';

const POLICY = `apiVersion: vou/v1
kind: Policy
metadata: {product: p, version: "1"}
rounding: half_up
on_unresolved: default
inputs:
  score: {type: decimal}
  canal: {type: enum, values: [app, loja]}
outputs:
  taxa: {type: decimal, default: 0}
flow:
  - id: grade
    type: decision_table
    hit_policy: first
    inputs: [input.canal]
    outputs: [output.taxa]
    rules:
      - [app, 0.09]
      - ["-", 0.10]
`;

const TESTS = `policy: {product: p, version: "1"}
cases:
  - name: no app
    input: {score: 0.9, canal: app}
    expect: {output: {taxa: 0.09}}
  - name: na loja
    input: {score: 0.9, canal: loja}
    expect: {output: {taxa: 0.10}}
`;

/** Motor falso: cada chamada fica pendente até o teste resolvê-la. */
class FakeEngine {
  checks: { resolve: (d: Diagnostic[]) => void }[] = [];
  decides: { input: string; resolve: (r: DecideResult) => void }[] = [];
  tests: { resolve: (r: TestsResult) => void }[] = [];
  check() {
    return new Promise<Diagnostic[]>((resolve) => this.checks.push({ resolve }));
  }
  decide(_p: string, _f: string, input: string) {
    return new Promise<DecideResult>((resolve) => this.decides.push({ input, resolve }));
  }
  runTests() {
    return new Promise<TestsResult>((resolve) => this.tests.push({ resolve }));
  }
}

const ok = (row: number): DecideResult => ({
  executed: true,
  diagnostics: [],
  status: 200,
  output: { taxa: row === 0 ? '0.09' : '0.10' },
  trace: [{ id: 'grade', type: 'decision_table', outcome: 'row', row }],
});

describe('AppState: simulação e testes ao vivo', () => {
  let state: AppState;
  let engine: FakeEngine;

  beforeEach(() => {
    engine = new FakeEngine();
    TestBed.configureTestingModule({ providers: [{ provide: VouEngine, useValue: engine }] });
    state = TestBed.inject(AppState);
    // primeira execução dos effects fora do fakeAsync, para os timers do teste serem simulados
    TestBed.tick();
  });

  /** Carrega a política e conclui o primeiro check sem erros. */
  function loaded() {
    state.policy.load(POLICY, 'yaml', 'policy.yaml');
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    engine.checks.shift()!.resolve([]);
    flushMicrotasks();
  }

  it('não simula enquanto falta input obrigatório', fakeAsync(() => {
    loaded();
    expect(state.simMissing()).toEqual(['score', 'canal']);
    expect(engine.decides.length).toBe(0);
    state.simInput.set({ score: '0.9' });
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    expect(engine.decides.length).toBe(0);
  }));

  it('roda decide quando o input fica completo e destaca o trace', fakeAsync(() => {
    loaded();
    state.simInput.set({ score: '0.9', canal: 'app' });
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    expect(engine.decides.length).toBe(1);
    expect(engine.decides[0].input).toBe('{"score": 0.9, "canal": "app"}');
    engine.decides.shift()!.resolve(ok(0));
    flushMicrotasks();
    expect(state.simResult()?.output?.['taxa']).toBe('0.09');
    expect(state.highlight()?.[0].row).toBe(0);
  }));

  it('descarta a resposta de uma execução antiga', fakeAsync(() => {
    loaded();
    state.simInput.set({ score: '0.9', canal: 'app' });
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    state.simInput.set({ score: '0.9', canal: 'loja' });
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    expect(engine.decides.length).toBe(2);
    const [old, recent] = engine.decides;
    recent.resolve(ok(1));
    flushMicrotasks();
    old.resolve(ok(0));
    flushMicrotasks();
    expect(state.simResult()?.output?.['taxa']).toBe('0.10');
  }));

  it('bloqueia a simulação e apaga o destaque com erro de check', fakeAsync(() => {
    loaded();
    state.simInput.set({ score: '0.9', canal: 'app' });
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    engine.decides.shift()!.resolve(ok(0));
    flushMicrotasks();
    expect(state.highlight()).not.toBeNull();

    state.policy.setText(['flow', 0, 'rules', 0, 1], '"x"');
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    engine.checks.shift()!.resolve([{ severity: 'error', code: 'type', message: 'tipo', path: 'flow[0].rules[0][1]' } as Diagnostic]);
    flushMicrotasks();
    expect(engine.decides.length).toBe(0);
    expect(state.highlight()).toBeNull();
  }));

  it('roda os testes depois da simulação e indexa os casos por nó', fakeAsync(() => {
    loaded();
    state.tests.load(TESTS, 'yaml', 'policy.tests.yaml');
    TestBed.tick();
    tick(CHECK_DEBOUNCE_MS);
    expect(engine.tests.length).toBe(1);
    engine.tests.shift()!.resolve({
      executed: true,
      diagnostics: [],
      passed: 1,
      failed: 1,
      cases: [
        { name: 'no app', passed: true, status: 200, expected: { output: { taxa: '0.09' } }, got: { output: { taxa: '0.0900' } }, trace: ok(0).trace },
        { name: 'na loja', passed: false, status: 200, expected: { output: { taxa: '0.10' } }, got: { output: { taxa: '0.0950' } }, trace: ok(1).trace },
      ],
    });
    flushMicrotasks();
    expect(state.testsStatus()).toEqual({ kind: 'done', passed: 1, total: 2 });
    const cases = state.casesByNode().get('grade')!;
    expect(cases.map((c) => [c.name, c.passed, c.row])).toEqual([['no app', true, 0], ['na loja', false, 1]]);
    expect(cases[1].diffs).toEqual([{ key: 'taxa', expected: '0.10', got: '0.0950' }]);
  }));
});
