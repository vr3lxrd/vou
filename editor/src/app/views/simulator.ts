import { Component, computed, inject, signal } from '@angular/core';
import { AppState } from '../core/app-state';
import { Path } from '../core/doc-store';
import { Dialogs } from '../core/dialogs';
import { TraceEntry } from '../core/models';
import { FormValues, InputForm, inputJson } from '../shared/input-form';
import { MatDialog } from '@angular/material/dialog';
import { scalarFromText } from '../core/doc-store';
import { Scalar } from 'yaml';

@Component({
  selector: 'vou-simulator',
  imports: [InputForm],
  template: `
    <div class="wrap">
      <div class="left">
        <vou-input-form [fields]="inputs()" [values]="values()" title="Input da simulação" prefix="sim-in-"
          (changed)="onChanged($event)" (replaceAll)="values.set($event)" />
        <div class="row act">
          <button class="btn primary" (click)="run()" [disabled]="blocked() || running()" data-testid="simulate">Simular</button>
          @if (blocked()) {
            <span class="err" data-testid="sim-blocked">A política tem {{ state.errorCount() }} erro(s). <button class="link" (click)="state.bottomTab.set('validation')">Ver validação</button></span>
          }
        </div>
      </div>
      <div class="right" data-testid="sim-result">
        @if (result(); as r) {
          @if (!r.executed) {
            <div class="err" data-testid="sim-not-executed">A simulação não rodou: a política tem erros de validação.</div>
          } @else {
            <div class="row"><span class="status s{{ r.status }}" data-testid="sim-status">{{ r.status }}</span>
              @if (stale()) { <span class="hint">(política alterada desde esta simulação)</span> }
              <span class="grow"></span>
              <button class="btn small" (click)="saveAsCase()" data-testid="save-as-case">Salvar como caso de teste</button>
            </div>
            @if (r.output) {
              <table class="out" data-testid="sim-output">
                @for (k of keys(r.output); track k) { <tr><td class="mono">{{ k }}</td><td class="mono" [attr.data-testid]="'out-' + k">{{ show(r.output[k]) }}</td></tr> }
              </table>
            }
            @if (r.error; as e) {
              <div class="err" data-testid="sim-error"><b>{{ e.code }}</b>{{ e.node ? ' no nó ' + e.node : '' }} {{ e.message }}
                @if (e.unresolved?.length) { · não resolvidos: {{ e.unresolved!.join(', ') }} }
                @for (v of e.violations ?? []; track v.field) { <div>{{ v.field }}: {{ v.message }}</div> }
              </div>
            }
            <div class="trace" data-testid="sim-trace">
              <div class="lbl">Trace</div>
              @for (t of r.trace ?? []; track $index) {
                <button class="t" (click)="goto(t)" [attr.data-testid]="'trace-' + $index">
                  <span class="mono id">{{ t.id }}</span>
                  <span class="ty">{{ t.type }}</span>
                  <span class="oc" [class.dim]="t.outcome === 'skipped' || t.outcome === 'no_match'">{{ outcome(t) }}</span>
                  @if (t.assignments) { <span class="as mono">{{ assigns(t) }}</span> }
                  @if (t.before !== undefined) { <span class="as mono" data-testid="round-change">{{ t.before }} → {{ t.after }}</span> }
                </button>
              }
            </div>
          }
        } @else {
          <p class="muted">Preencha o input e clique em Simular.</p>
        }
      </div>
    </div>
  `,
  styles: `
    .wrap { display: grid; grid-template-columns: minmax(280px, 1fr) minmax(320px, 1.4fr); gap: 16px; padding: 10px; }
    .act { margin-top: 10px; } .grow { flex: 1; }
    .status { font-weight: 700; padding: 1px 10px; border-radius: 10px; background: #e3f4e8; color: var(--vou-hit); }
    .status.s400, .status.s422 { background: var(--vou-error-bg); color: var(--vou-error); }
    table.out { border-collapse: collapse; margin: 8px 0; } table.out td { padding: 2px 12px 2px 0; border-bottom: 1px solid #eef0f3; }
    .lbl { font-size: 11px; color: var(--vou-muted); margin: 6px 0 2px; }
    .t { display: flex; gap: 8px; width: 100%; text-align: left; border: 0; border-bottom: 1px solid #f0f2f5; background: transparent; padding: 3px 4px; cursor: pointer; font: inherit; align-items: baseline; }
    .t:hover { background: #f1f4f8; }
    .id { font-weight: 600; } .ty { color: var(--vou-muted); font-size: 11px; } .oc { color: var(--vou-hit); } .oc.dim { color: var(--vou-muted); } .as { color: #444; font-size: 12px; }
  `,
})
export class Simulator {
  readonly state = inject(AppState);
  private readonly dialogs = new Dialogs(inject(MatDialog));
  readonly values = signal<FormValues>({});
  readonly running = signal(false);

  readonly inputs = computed(() => this.state.contract().filter((f) => f.ns === 'input'));
  readonly blocked = computed(() => this.state.errorCount() > 0);
  readonly result = computed(() => this.state.sim()?.result ?? null);
  readonly stale = computed(() => !!this.state.sim() && this.state.sim()!.version !== this.state.policy.version());

  onChanged(e: { name: string; value: string | boolean | undefined }) {
    this.values.update((v) => ({ ...v, [e.name]: e.value }));
  }

  async run() {
    this.running.set(true);
    try {
      await this.state.simulate(inputJson(this.inputs(), this.values()));
    } finally {
      this.running.set(false);
    }
  }

  keys(o: Record<string, unknown>) {
    return Object.keys(o);
  }
  show(v: unknown): string {
    return typeof v === 'string' || typeof v === 'boolean' ? String(v) : JSON.stringify(v);
  }
  outcome(t: TraceEntry) {
    if (t.type === 'decision_table') return t.outcome === 'row' ? `linha ${t.row}` : 'no_match';
    return t.outcome;
  }
  assigns(t: TraceEntry) {
    return Object.entries(t.assignments ?? {}).map(([k, v]) => `${k}=${this.show(v)}`).join('  ');
  }

  goto(t: TraceEntry) {
    const idx = ((this.state.policy.view()['flow'] as { id: string }[]) ?? []).findIndex((n) => n.id === t.id);
    if (idx >= 0) {
      this.state.section.set('flow');
      this.state.selectedNode.set(idx);
    }
  }

  /** Cria um caso de teste a partir da última simulação. */
  async saveAsCase() {
    const sim = this.state.sim();
    if (!sim?.result.executed) return;
    if (!this.state.tests.loaded()) {
      this.state.notifyError('Crie ou abra um arquivo de testes primeiro (aba Testes).');
      this.state.section.set('tests');
      return;
    }
    const existing = (this.state.tests.view()['cases'] as { name: string }[] | undefined)?.map((c) => c.name) ?? [];
    const name = await this.dialogs.prompt({
      title: 'Salvar simulação como caso',
      label: 'Nome do caso',
      ok: 'Salvar',
      validate: (v) => (!v.trim() ? 'o nome é obrigatório' : existing.includes(v.trim()) ? 'já existe um caso com este nome' : null),
    });
    if (name === undefined) return;
    const r = sim.result;
    const input: Record<string, Scalar | string | boolean> = {};
    for (const f of this.inputs()) {
      const v = this.values()[f.name];
      if (v === undefined || v === '') continue;
      input[f.name] = f.type === 'bool' ? v === true || v === 'true' : f.type === 'int' || f.type === 'decimal' ? scalarFromText(String(v)) : String(v);
    }
    let expect: Record<string, unknown>;
    if (r.status === 200 && r.output) {
      const out: Record<string, unknown> = {};
      for (const f of this.state.contract().filter((c) => c.ns === 'output')) {
        const v = r.output[f.name];
        if (v === undefined) continue;
        out[f.name] = f.type === 'int' || f.type === 'decimal' ? scalarFromText(String(v)) : v;
      }
      expect = { output: out };
    } else if (r.status === 422 && r.error) {
      expect = { error: r.error.code };
    } else {
      this.state.notifyError('Só simulações com resultado (200) ou erro 422 viram casos de teste.');
      return;
    }
    const path: Path = ['cases'];
    this.state.tests.insert(path, { name: name.trim(), input, expect });
    this.state.notify(`Caso "${name.trim()}" adicionado aos testes.`);
  }
}
