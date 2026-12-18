import { Icon } from '../shared/ui/icon';
import { Component, computed, inject, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { Scalar } from 'yaml';
import { AppState } from '../core/app-state';
import { Dialogs } from '../core/dialogs';
import { scalarFromText } from '../core/doc-store';
import { ContractField, TraceEntry } from '../core/models';
import { stepText } from '../core/flow-ops';
import { FormValues, InputForm } from '../shared/input-form';
import { Button } from '../shared/ui/button';

type CaseView = { name?: string; input?: Record<string, string | boolean>; expect?: { output?: Record<string, string | boolean>; error?: string } };

@Component({
  selector: 'vou-tests-view',
  imports: [InputForm, Icon, Button],
  template: `
    @if (state.tests.loaded()) {
      <div class="bar row">
        <span class="mono fname">{{ state.tests.fileName() }}</span>
        @if (state.tests.dirty()) { <span class="dirty" role="img" aria-label="testes com alterações não salvas" title="Alterações não salvas"></span> }
        <span class="grow"></span>
        <button vou-button icon="refresh" (click)="run()" [disabled]="running() || state.errorCount() > 0" data-testid="run-tests">Rodar testes</button>
      </div>
    }

    @if (state.testsMismatch(); as m) {
      <div class="alert" data-testid="tests-mismatch">
        Os testes são de <b>{{ m.tests }}</b>, mas a política é <b>{{ m.policy }}</b>.
        <button class="btn small" (click)="state.syncTestsVersion()" data-testid="tests-sync">Atualizar o arquivo de testes</button>
      </div>
    }
    @if (state.errorCount() > 0 && state.tests.loaded()) {
      <div class="muted">A política tem erros; corrija-os para rodar os testes.</div>
    }

    @if (!state.tests.loaded()) {
      <div class="empty">
        <p class="muted">Crie ou abra um arquivo de testes (<code>&lt;nome&gt;.tests.yaml|json</code>) para editar os casos. Eles rodam sozinhos a cada alteração.</p>
        <div class="row">
          <button vou-button variant="primary" icon="file_open" (click)="state.openTests()" data-testid="tests-open">Abrir testes…</button>
          <button vou-button icon="playlist_add" (click)="state.newTests()" data-testid="tests-new">Novo arquivo de testes</button>
        </div>
      </div>
    } @else {
      @if (summary(); as s) {
        <div class="summary" [class.bad]="s.failed > 0" data-testid="tests-summary" [attr.data-passed]="s.passed" [attr.data-failed]="s.failed">
          <vou-icon [name]="s.failed > 0 ? 'cancel' : 'check_circle'" />{{ s.passed }} de {{ s.passed + s.failed }} passam
        </div>
        @for (d of s.diagnostics; track $index) { <div class="err" data-testid="tests-diag">{{ d.file }}: {{ d.message }} <span class="muted mono">{{ d.path }}</span></div> }
      }
      <div class="wrap">
        <aside class="list" data-testid="cases-list">
          <div class="row title"><b>Casos ({{ cases().length }})</b><span class="grow"></span><button vou-button size="small" variant="ghost" icon="add" (click)="addCase()" data-testid="add-case">Caso</button></div>
          @for (c of cases(); track $index; let i = $index) {
            <div class="item" [class.sel]="i === sel()" [class.fail]="status(c.name) === 'fail'" [class.pass]="status(c.name) === 'pass'" (click)="sel.set(i)" [attr.data-testid]="'case-' + i">
              <span class="st"><vou-icon [name]="status(c.name) === 'pass' ? 'check_circle' : status(c.name) === 'fail' ? 'cancel' : 'radio_button_unchecked'" /><span class="sr-only">{{ status(c.name) === 'pass' ? 'aprovado' : status(c.name) === 'fail' ? 'reprovado' : 'não executado' }}</span></span>
              <span class="nm">{{ c.name }}</span>
              <span class="ops">
                <button class="icon-btn" (click)="dup(i); $event.stopPropagation()" title="Duplicar" [attr.aria-label]="'Duplicar caso ' + c.name" [attr.data-testid]="'case-dup-' + i"><vou-icon name="content_copy" /></button>
                <button class="icon-btn danger" (click)="remove(i); $event.stopPropagation()" title="Remover" [attr.aria-label]="'Remover caso ' + c.name" [attr.data-testid]="'case-del-' + i"><vou-icon name="delete" /></button>
              </span>
            </div>
          }
        </aside>
        <section class="editor">
          @if (current(); as c) {
            <label class="nm2" title="name">Nome <input type="text" [value]="c.name ?? ''" (change)="setName($event)" [class.invalid]="nameBad()" data-testid="case-name" />
              @if (nameBad()) { <span class="err">{{ nameBad() }}</span> }
            </label>
            <vou-input-form [fields]="inputs()" [values]="inputValues()" title="Entrada" (changed)="setInput($event)" (replaceAll)="replaceInput($event)" />
            <div class="exp">
              <div class="row"><b>Esperado</b>
                <label title="expect.output"><input type="radio" name="kind" [checked]="!c.expect?.error" (change)="setKind('output')" data-testid="expect-output-radio" /> saídas</label>
                <label title="expect.error"><input type="radio" name="kind" [checked]="!!c.expect?.error" (change)="setKind('error')" data-testid="expect-error-radio" /> erro</label>
              </div>
              @if (c.expect?.error) {
                <select aria-label="Erro esperado" [value]="c.expect?.error" (change)="state.tests.setText(['cases', sel(), 'expect', 'error'], $any($event.target).value, true)" data-testid="expect-error">
                  <option value="unresolved" [selected]="c.expect?.error === 'unresolved'">unresolved</option>
                  <option value="evaluation_error" [selected]="c.expect?.error === 'evaluation_error'">evaluation_error</option>
                </select>
              } @else {
                <table>
                  @for (o of outputs(); track o.name) {
                    <tr>
                      <td><input type="checkbox" [checked]="has(c, o.name)" (change)="toggleOut(o, $any($event.target).checked)" [attr.aria-label]="'Conferir ' + o.name" [attr.data-testid]="'expect-use-' + o.name" /></td>
                      <td class="mono">{{ o.name }}</td>
                      <td>
                        @if (o.type === 'bool') {
                          <input type="checkbox" [disabled]="!has(c, o.name)" [checked]="c.expect?.output?.[o.name] === true" (change)="setOut(o, $any($event.target).checked)" [attr.aria-label]="'Valor esperado de ' + o.name" />
                        } @else {
                          <input type="text" [disabled]="!has(c, o.name)" [value]="c.expect?.output?.[o.name] ?? ''" (input)="setOut(o, $any($event.target).value)" [attr.aria-label]="'Valor esperado de ' + o.name" [attr.data-testid]="'expect-' + o.name" />
                        }
                      </td>
                    </tr>
                  }
                </table>
              }
            </div>
            @if (failure(c.name); as f) {
              <div class="fail-detail" data-testid="case-failure">
                <b>Reprovado</b>
                <div>esperado: <code>{{ json(f.expected) }}</code></div>
                <div>obtido: <code>{{ json(f.got) }}</code></div>
                <div class="lbl">caminho percorrido (trace)</div>
                @for (t of f.trace ?? []; track $index) {
                  <div class="mono tr">{{ t.id }} · {{ step(t) }}</div>
                }
              </div>
            }
          } @else {
            <p class="muted">Selecione ou adicione um caso.</p>
          }
        </section>
      </div>
    }
  `,
  styles: `
    .bar { margin-bottom: 10px; } .grow { flex: 1; } .fname { font-size: 13px; }
    .dirty { width: 7px; height: 7px; border-radius: 50%; background: var(--vou-warning); }
    .empty { padding: 24px 0; } .empty .row { margin-top: 12px; }
    .alert { background: var(--vou-warn-bg); border: 1px solid var(--vou-warn); border-radius: 6px; padding: 6px 10px; margin-bottom: 8px; }
    .summary { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; padding: 4px 10px 4px 8px; border-radius: 999px; background: var(--vou-success-soft); color: var(--vou-success); margin-bottom: 10px; --vou-icon-size: 16px; }
    .summary.bad { background: var(--vou-error-bg); color: var(--vou-error); }
    .wrap { display: grid; grid-template-columns: 270px minmax(0, 1fr); gap: 14px; align-items: start; }
    .list, .editor { background: var(--vou-panel); border: 1px solid var(--vou-border); border-radius: 6px; padding: 8px 10px; }
    .item { display: flex; gap: 6px; align-items: center; padding: 5px 4px; cursor: pointer; border-radius: 4px; border: 1px solid transparent; }
    .item.sel { border-color: #1a5fb4; background: #eef4fd; } .item:hover { background: #f1f4f8; }
    .item.pass .st { color: var(--vou-hit); } .item.fail .st { color: var(--vou-error); font-weight: 700; }
    .nm { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ops { display: none; } .item:hover .ops, .item.sel .ops { display: inline-flex; }
    .mini { font-size: 12px; border: 0; background: transparent; cursor: pointer; }
    .nm2 { display: flex; gap: 8px; align-items: center; margin-bottom: 10px; font-size: 12px; color: var(--vou-muted); } .nm2 input { flex: 1; }
    .exp { margin-top: 12px; } .exp label { font-size: 12px; margin-left: 10px; } .exp table td { padding: 2px 8px 2px 0; }
    .fail-detail { margin-top: 12px; background: var(--vou-error-bg); border: 1px solid var(--vou-error); border-radius: 6px; padding: 8px 10px; }
    .lbl { font-size: 12px; color: var(--vou-muted); margin-top: 4px; } .tr { font-size: 12px; }
    .title { margin-bottom: 4px; }
  `,
})
export class TestsView {
  readonly state = inject(AppState);
  private readonly dialogs = new Dialogs(inject(MatDialog));
  readonly sel = this.state.selectedCase;
  readonly running = signal(false);

  readonly cases = computed<CaseView[]>(() => ((this.state.tests.view()['cases'] as CaseView[]) ?? []).map((c) => c ?? {}));
  readonly current = computed(() => this.cases()[Math.min(this.sel(), this.cases().length - 1)] ?? null);
  readonly inputs = computed<ContractField[]>(() => this.state.contract().filter((f) => f.ns === 'input'));
  readonly outputs = computed<ContractField[]>(() => this.state.contract().filter((f) => f.ns === 'output'));
  readonly inputValues = computed<FormValues>(() => ({ ...(this.current()?.input ?? {}) }));

  readonly summary = computed(() => this.state.testsResult());

  nameBad() {
    const name = this.current()?.name ?? '';
    return !name.trim() ? 'o nome é obrigatório' : this.cases().filter((c) => c.name === name).length > 1 ? 'nome duplicado' : '';
  }

  status(name?: string): 'pass' | 'fail' | '' {
    const c = this.summary()?.cases.find((x) => x.name === name);
    return c ? (c.passed ? 'pass' : 'fail') : '';
  }
  failure(name?: string) {
    const c = this.summary()?.cases.find((x) => x.name === name);
    return c && !c.passed ? c : null;
  }
  step(t: TraceEntry) {
    if (t.type === 'default') return 'padrão';
    if (t.type === 'rounding') return `${t.before} → ${t.after}`;
    return stepText(t);
  }
  json(v: unknown) {
    return JSON.stringify(v);
  }
  has(c: CaseView, name: string) {
    return c.expect?.output !== undefined && name in c.expect.output;
  }

  async run() {
    this.running.set(true);
    try {
      await this.state.runTests();
    } finally {
      this.running.set(false);
    }
  }

  async addCase() {
    const existing = this.cases().map((c) => c.name);
    let i = this.cases().length + 1;
    while (existing.includes(`caso ${i}`)) i++;
    const out = this.outputs()[0];
    const input: Record<string, unknown> = {};
    for (const f of this.inputs()) input[f.name] = f.type === 'bool' ? false : f.type === 'int' || f.type === 'decimal' ? scalarFromText('0') : f.type === 'enum' ? (f.values?.[0] ?? '') : '';
    const expect = out ? { output: { [out.name]: out.type === 'bool' ? false : out.type === 'string' || out.type === 'enum' ? '' : scalarFromText('0') } } : { error: 'unresolved' };
    this.state.tests.insert(['cases'], { name: `caso ${i}`, input, expect });
    this.sel.set(this.cases().length - 1);
  }
  dup(i: number) {
    this.state.tests.duplicate(['cases'], i);
    let n = 2;
    const base = this.cases()[i].name ?? 'caso';
    while (this.cases().some((c) => c.name === `${base} (${n})`)) n++;
    this.state.tests.setText(['cases', i + 1, 'name'], `${base} (${n})`, true);
    this.sel.set(i + 1);
  }
  remove(i: number) {
    this.state.tests.remove(['cases'], i);
    this.sel.set(Math.max(0, Math.min(i, this.cases().length - 2)));
  }
  setName(ev: Event) {
    this.state.tests.setText(['cases', this.sel(), 'name'], (ev.target as HTMLInputElement).value, true);
  }

  setInput(e: { name: string; value: string | boolean | undefined }) {
    const f = this.inputs().find((x) => x.name === e.name);
    const path = ['cases', this.sel(), 'input', e.name];
    if (e.value === undefined) this.state.tests.delete(path);
    else if (typeof e.value === 'boolean') this.state.tests.setBool(path, e.value);
    else this.state.tests.setText(path, e.value, f?.type === 'string' || f?.type === 'enum');
  }
  replaceInput(v: FormValues) {
    const obj: Record<string, Scalar | boolean | string> = {};
    for (const [k, val] of Object.entries(v)) {
      const f = this.inputs().find((x) => x.name === k);
      obj[k] = typeof val === 'boolean' ? val : f?.type === 'string' || f?.type === 'enum' ? String(val) : scalarFromText(String(val));
    }
    this.state.tests.setValue(['cases', this.sel(), 'input'], obj);
  }

  setKind(kind: 'output' | 'error') {
    const base = ['cases', this.sel(), 'expect'];
    if (kind === 'error') this.state.tests.setValue(base, { error: 'unresolved' });
    else this.state.tests.setValue(base, { output: this.outputs().length ? { [this.outputs()[0].name]: scalarFromText('0') } : {} });
  }
  toggleOut(o: ContractField, on: boolean) {
    const path = ['cases', this.sel(), 'expect', 'output', o.name];
    if (!on) this.state.tests.delete(path);
    else this.state.tests.setText(path, o.type === 'bool' ? 'false' : o.type === 'string' || o.type === 'enum' ? '' : '0', o.type === 'string' || o.type === 'enum');
  }
  setOut(o: ContractField, v: string | boolean) {
    const path = ['cases', this.sel(), 'expect', 'output', o.name];
    if (typeof v === 'boolean') this.state.tests.setBool(path, v);
    else this.state.tests.setText(path, v, o.type === 'string' || o.type === 'enum');
  }
}
