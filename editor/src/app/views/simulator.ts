import { Component, computed, inject } from '@angular/core';
import { AppState } from '../core/app-state';
import { TraceEntry } from '../core/models';
import { InputForm } from '../shared/input-form';
import { Icon } from '../shared/ui/icon';
import { Badge } from '../shared/ui/badge';
import { Button } from '../shared/ui/button';
import { stepText } from '../core/flow-ops';

@Component({
  selector: 'vou-simulator',
  imports: [InputForm, Icon, Badge, Button],
  template: `
    <header class="top">
      <h2>Simulação</h2>
      @if (state.simRunning()) { <span class="live" data-testid="sim-running">calculando…</span> }
      @else if (result()?.executed && !blocked()) { <span class="live ok">ao vivo</span> }
      <span class="grow"></span>
      <button class="icon-btn" (click)="state.inspectorOpen.set(false)" title="Fechar simulação" aria-label="Fechar simulação" data-testid="inspector-close"><vou-icon name="right_panel_close" /></button>
    </header>

    <div class="scroll">
      <vou-input-form [fields]="inputs()" [values]="state.simInput()" [errors]="state.simViolations()" title="Entrada" prefix="sim-in-"
        layout="stack" [segmented]="true" (changed)="onChanged($event)" (replaceAll)="state.simInput.set($event)" />

      <section class="res" data-testid="sim-result" aria-live="polite">
        <div class="ttl">Resultado</div>
        @if (blocked()) {
          <div class="note err" data-testid="sim-blocked">
            <vou-icon name="error" /> <span>A política tem {{ state.errorCount() }} erro(s); a simulação está pausada.
            <button class="link" (click)="state.problemsOpen.set(true)" data-testid="sim-show-problems">Ver problemas</button></span>
          </div>
        } @else if (state.simMissing().length) {
          <p class="muted" data-testid="sim-missing">Preencha {{ state.simMissing().join(', ') }} para simular.</p>
        } @else if (result(); as r) {
          @if (!r.executed) {
            <div class="note err" data-testid="sim-not-executed">A simulação não rodou: a política tem erros de validação.</div>
          } @else {
            <div class="status-row">
              <vou-badge [tone]="r.status === 200 ? 'success' : 'danger'" data-testid="sim-status">{{ r.status }}</vou-badge>
              <span class="st-l">{{ r.status === 200 ? 'decisão calculada' : r.status === 422 ? 'não foi possível decidir' : 'input inválido' }}</span>
            </div>
            @if (r.output) {
              @if (main(); as m) {
                @if (r.output[m] !== undefined) {
                  <div class="main-out">
                    <span class="k mono">{{ m }}</span>
                    <span class="v mono" [attr.data-testid]="'out-' + m">{{ show(r.output[m]) }}</span>
                  </div>
                }
              }
              <dl class="out" data-testid="sim-output">
                @for (k of others(r.output); track k) { <div class="kv"><dt class="mono">{{ k }}</dt><dd class="mono" [attr.data-testid]="'out-' + k">{{ show(r.output[k]) }}</dd></div> }
              </dl>
            }
            @if (r.error; as e) {
              <div class="note err" data-testid="sim-error"><b>{{ e.code }}</b>{{ e.node ? ' no nó ' + e.node : '' }} {{ e.message }}
                @if (e.unresolved?.length) { · não resolvidos: {{ e.unresolved!.join(', ') }} }
              </div>
            }
            @for (t of rounding(r.trace); track t.id) {
              <div class="round mono" data-testid="round-change"><vou-icon name="tune" /> {{ t.id }}: {{ t.before }} → {{ t.after }}</div>
            }
            <button vou-button size="small" icon="add" (click)="saveAsCase()" data-testid="save-as-case">Salvar como caso de teste</button>

            <details class="trace" data-testid="sim-trace">
              <summary>Trace completo <span class="muted">({{ r.trace?.length ?? 0 }})</span></summary>
              @for (t of r.trace ?? []; track $index) {
                <button class="t" (click)="goto(t)" [attr.data-testid]="'trace-' + $index">
                  <span class="mono id">{{ t.id }}</span>
                  <span class="oc" [class.dim]="t.outcome === 'skipped' || t.outcome === 'no_match'">{{ outcome(t) }}</span>
                  @if (t.assignments) { <span class="as mono">{{ assigns(t) }}</span> }
                </button>
              }
            </details>
          }
        } @else {
          <p class="muted">Preencha a entrada para simular.</p>
        }
      </section>
    </div>
    <footer class="foot">
      <button vou-button icon="play_arrow" (click)="run()" [disabled]="blocked() || state.simRunning()" data-testid="simulate">Simular agora</button>
    </footer>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; height: 100%; background: var(--vou-surface); }
    .top { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 8px 0 16px; border-bottom: 1px solid var(--vou-line); flex: none; }
    h2 { margin: 0; font-size: 14px; font-weight: 600; }
    .live { font-size: 12px; color: var(--vou-text-faint); } .live.ok { color: var(--vou-success); }
    .grow { flex: 1; }
    .scroll { flex: 1; min-height: 0; overflow: auto; padding: 14px 16px; display: flex; flex-direction: column; gap: 18px; }
    .ttl { font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--vou-text-faint); margin-bottom: 8px; }
    .res { display: flex; flex-direction: column; gap: 10px; }
    .res .ttl { margin-bottom: -2px; }
    .res p { margin: 0; font-size: 13px; }
    .status-row { display: flex; align-items: center; gap: 8px; } .st-l { font-size: 12px; color: var(--vou-text); }
    .main-out { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: var(--vou-radius-lg); background: var(--vou-success-soft); }
    .main-out .k { font-size: 12px; color: var(--vou-success); }
    .main-out .v { font-size: 22px; font-weight: 600; color: var(--vou-text-strong); }
    dl.out { margin: 0; } .kv { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px solid var(--vou-line-faint); font-size: 13px; }
    dt { color: var(--vou-text); } dd { margin: 0; color: var(--vou-text-strong); }
    .note { display: flex; gap: 6px; align-items: flex-start; font-size: 13px; padding: 8px 10px; border-radius: var(--vou-radius); --vou-icon-size: 16px; }
    .note.err { background: var(--vou-danger-soft); color: var(--vou-danger); }
    .round { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--vou-text); --vou-icon-size: 14px; }
    .res > button[vou-button] { align-self: flex-start; }
    .trace summary { cursor: pointer; font-size: 12px; color: var(--vou-text); padding: 4px 0; }
    .t { display: flex; gap: 8px; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--vou-line-faint); background: transparent; padding: 4px 2px; cursor: pointer; font: inherit; font-size: 12px; align-items: baseline; flex-wrap: wrap; }
    .t:hover { background: var(--vou-hover); }
    .id { font-weight: 600; } .oc { color: var(--vou-success); } .oc.dim { color: var(--vou-text-faint); } .as { color: var(--vou-text); }
    .foot { flex: none; padding: 10px 16px; border-top: 1px solid var(--vou-line); display: flex; }
    .foot button { flex: 1; }
  `,
})
export class Simulator {
  readonly state = inject(AppState);

  readonly inputs = computed(() => this.state.contract().filter((f) => f.ns === 'input'));
  readonly blocked = computed(() => this.state.errorCount() > 0);
  readonly result = computed(() => this.state.simResult());
  /** Output principal: o primeiro do contrato. */
  readonly main = computed(() => this.state.contract().find((f) => f.ns === 'output')?.name ?? '');

  others(o: Record<string, unknown>) {
    return Object.keys(o).filter((k) => k !== this.main());
  }
  rounding(trace: TraceEntry[] | undefined) {
    return (trace ?? []).filter((t) => t.type === 'rounding' && t.before !== undefined);
  }

  onChanged(e: { name: string; value: string | boolean | undefined }) {
    this.state.simInput.update((v) => ({ ...v, [e.name]: e.value }));
  }

  async run() {
    await this.state.simulateNow();
  }

  keys(o: Record<string, unknown>) {
    return Object.keys(o);
  }
  show(v: unknown): string {
    return typeof v === 'string' || typeof v === 'boolean' ? String(v) : JSON.stringify(v);
  }
  outcome(t: TraceEntry) {
    if (t.type === 'default') return 'padrão';
    if (t.type === 'rounding') return `${t.before} → ${t.after}`;
    return stepText(t);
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

  saveAsCase() {
    return this.state.saveSimAsCase();
  }
}
