import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { Component, computed, effect, inject } from '@angular/core';
import { AppState } from '../core/app-state';
import { scalarFromText } from '../core/doc-store';
import { defaultFor } from './assign-list';
import { DecisionTableEditor } from './decision-table';
import { ExpressionNodeEditor, RuleEditor } from './node-editors';

type NodeView = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

@Component({
  selector: 'vou-flow-view',
  imports: [DragDropModule, RuleEditor, ExpressionNodeEditor, DecisionTableEditor],
  template: `
    <div class="wrap">
      <aside class="list" cdkDropList (cdkDropListDropped)="drop($event)" data-testid="flow-list">
        <div class="title">Flow <span class="muted">({{ nodes().length }})</span></div>
        @for (n of nodes(); track $index; let i = $index) {
          <div class="item" cdkDrag cdkDragLockAxis="y" [class.sel]="i === sel()" [class.hit]="traceOutcome(n['id']) !== ''"
            (click)="select(i)" [attr.data-testid]="'node-' + i" [attr.data-node-id]="n['id']">
            <span class="handle" cdkDragHandle title="Arraste para reordenar" [attr.data-testid]="'drag-' + i">⠿</span>
            <div class="main">
              <div class="id mono">{{ n['id'] }}</div>
              <div class="sum">{{ summary(n) }}</div>
            </div>
            <span class="type t-{{ n['type'] }}">{{ n['type'] === 'decision_table' ? 'tabela' : n['type'] === 'rule' ? 'regra' : 'expr' }}</span>
            @if (errs(i); as e) { <span class="badge err" title="erros neste nó">{{ e }}</span> }
            @else if (warns(i); as w) { <span class="badge warn" title="avisos neste nó">{{ w }}</span> }
            <span class="ops">
              <button class="mini" (click)="dup(i); $event.stopPropagation()" title="Duplicar" [attr.data-testid]="'dup-' + i">⎘</button>
              <button class="mini" (click)="remove(i); $event.stopPropagation()" title="Remover" [attr.data-testid]="'del-' + i">✕</button>
            </span>
          </div>
        }
        <div class="add row">
          <button class="btn small" (click)="add('rule')" data-testid="add-rule">+ regra</button>
          <button class="btn small" (click)="add('decision_table')" data-testid="add-table">+ tabela</button>
          <button class="btn small" (click)="add('expression')" data-testid="add-expression">+ expressão</button>
        </div>
      </aside>

      <section class="editor">
        @if (current(); as n) {
          <div class="idrow row">
            <label>id
              <input type="text" [value]="n['id']" (change)="rename($event)" [class.invalid]="idBad()" data-testid="node-id" />
            </label>
            @if (idBad()) { <span class="err">{{ idBad() }}</span> }
          </div>
          @for (d of nodeDiags(); track $index) {
            <div class="diag" [class.err]="d.severity === 'error'" [class.warn]="d.severity === 'warning'">{{ d.message }}</div>
          }
          @switch (n['type']) {
            @case ('rule') { <vou-rule-editor [index]="sel()" [node]="n" /> }
            @case ('expression') { <vou-expression-editor [index]="sel()" [node]="n" /> }
            @case ('decision_table') { <vou-decision-table [index]="sel()" [node]="n" /> }
          }
        } @else {
          <p class="muted">Nenhum nó no flow. Adicione uma regra, tabela ou expressão.</p>
        }
      </section>
    </div>
  `,
  styles: `
    .wrap { display: grid; grid-template-columns: 290px minmax(0, 1fr); gap: 14px; align-items: start; }
    .list { background: var(--vou-panel); border: 1px solid var(--vou-border); border-radius: 6px; padding: 8px; }
    .title { font-weight: 600; margin: 0 4px 6px; }
    .item { display: flex; align-items: center; gap: 6px; padding: 6px; border: 1px solid transparent; border-radius: 5px; cursor: pointer; background: #fff; }
    .item:hover { background: #f1f4f8; }
    .item.sel { border-color: #1a5fb4; background: #eef4fd; }
    .item.hit { box-shadow: inset 3px 0 0 var(--vou-hit); }
    .handle { cursor: grab; color: var(--vou-muted); }
    .main { flex: 1; min-width: 0; }
    .id { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sum { font-size: 11px; color: var(--vou-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .type { font-size: 10px; padding: 1px 6px; border-radius: 8px; background: #e8ecf2; }
    .t-rule { background: #e3eefc; } .t-decision_table { background: #efe5fb; } .t-expression { background: #e3f4e8; }
    .badge { font-size: 11px; padding: 0 6px; border-radius: 8px; color: #fff; }
    .badge.err { background: var(--vou-error); } .badge.warn { background: var(--vou-warn); }
    .ops { display: none; }
    .item:hover .ops, .item.sel .ops { display: inline-flex; }
    .mini { font-size: 11px; padding: 0 4px; border: 0; background: transparent; cursor: pointer; border-radius: 3px; }
    .mini:hover { background: #dde3ec; }
    .add { margin-top: 8px; padding: 0 4px; }
    .editor { background: var(--vou-panel); border: 1px solid var(--vou-border); border-radius: 6px; padding: 12px 14px; min-width: 0; }
    .idrow { margin-bottom: 8px; } .idrow label { font-size: 12px; color: var(--vou-muted); display: flex; align-items: center; gap: 6px; }
    .diag { font-size: 12px; margin-bottom: 4px; }
    .cdk-drag-preview { box-shadow: 0 4px 14px #0003; background: #fff; border-radius: 5px; padding: 6px; display: flex; gap: 6px; }
    .cdk-drag-placeholder { opacity: .3; }
    .cdk-drag-animating { transition: transform 200ms; }
  `,
})
export class FlowView {
  readonly state = inject(AppState);
  readonly nodes = computed<NodeView[]>(() => ((this.state.policy.view()['flow'] as NodeView[]) ?? []).map((n) => n ?? {}));
  readonly sel = computed(() => Math.max(0, Math.min(this.state.selectedNode(), this.nodes().length - 1)));
  readonly current = computed(() => this.nodes()[this.sel()] ?? null);

  readonly nodeDiags = computed(() => {
    const prefix = `flow[${this.sel()}]`;
    const out = [];
    for (const [p, ds] of this.state.diagByPath()) {
      // diagnósticos do nó em si (renderizados nos campos específicos ficam nos editores)
      if (p === prefix) out.push(...ds);
    }
    return out;
  });

  readonly idBad = computed(() => {
    const id = String(this.current()?.['id'] ?? '');
    const dup = this.nodes().filter((n) => n['id'] === id).length > 1;
    if (dup) return 'id duplicado';
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id)) return 'id inválido';
    return '';
  });

  constructor() {
    effect(() => {
      const f = this.state.focus();
      if (f && f.path[0] === 'flow' && typeof f.path[1] === 'number') this.state.selectedNode.set(f.path[1]);
    });
  }

  select(i: number) {
    this.state.selectedNode.set(i);
  }

  errs(i: number): number {
    return this.countDiags(i, 'error');
  }
  warns(i: number): number {
    return this.countDiags(i, 'warning');
  }
  private countDiags(i: number, sev: string): number {
    const p = `flow[${i}]`;
    return this.state.diagnostics().filter((d) => d.severity === sev && (d.path === p || d.path.startsWith(p + '.') || d.path.startsWith(p + '['))).length;
  }

  traceOutcome(id: string): string {
    const e = this.state.highlight()?.find((t) => t.id === id && t.type !== 'default' && t.type !== 'rounding');
    return e && e.outcome !== 'skipped' && e.outcome !== 'no_match' ? e.outcome : '';
  }

  summary(n: NodeView): string {
    switch (n['type']) {
      case 'rule':
        return String(n['when'] ?? '');
      case 'decision_table':
        return `${((n['rules'] as unknown[]) ?? []).length} linhas · ${n['hit_policy'] ?? ''}`;
      default:
        return Object.keys(n['set'] ?? {}).join(', ');
    }
  }

  drop(ev: CdkDragDrop<unknown>) {
    this.state.policy.move(['flow'], ev.previousIndex, ev.currentIndex);
    this.state.selectedNode.set(ev.currentIndex);
  }

  rename(ev: Event) {
    const el = ev.target as HTMLInputElement;
    const id = el.value.trim();
    const old = this.current()?.['id'];
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(id) || this.nodes().some((n, i) => i !== this.sel() && n['id'] === id)) {
      el.value = old;
      this.state.notifyError(`Id inválido ou já usado: "${id}"`);
      return;
    }
    this.state.policy.setText(['flow', this.sel(), 'id'], id, true);
  }

  private newId(base: string) {
    const ids = new Set(this.nodes().map((n) => n['id']));
    let i = 1;
    while (ids.has(`${base}_${i}`)) i++;
    return `${base}_${i}`;
  }

  add(type: 'rule' | 'decision_table' | 'expression') {
    const out = this.state.contract().find((f) => f.ns === 'output') ?? this.state.contract().find((f) => f.ns === 'var');
    const inp = this.state.contract().find((f) => f.ns === 'input');
    const target = out ? `${out.ns}.${out.name}` : 'output.resultado';
    const val = scalarFromText(String(defaultFor(out?.type ?? 'decimal')));
    let node: Record<string, unknown>;
    if (type === 'rule') node = { id: this.newId('regra'), type, when: 'true', then: { [target]: val } };
    else if (type === 'expression') node = { id: this.newId('expr'), type, set: { [target]: val } };
    else node = {
      id: this.newId('tabela'), type, hit_policy: 'first',
      inputs: [inp ? `input.${inp.name}` : 'input.campo'], outputs: [target],
      rules: [[scalarFromText('-'), val]],
    };
    const at = this.nodes().length === 0 ? 0 : this.sel() + 1;
    this.state.policy.insert(['flow'], node, at);
    this.state.selectedNode.set(at);
  }

  dup(i: number) {
    const id = this.newId(String(this.nodes()[i]['id']).replace(/_\d+$/, ''));
    this.state.policy.duplicate(['flow'], i);
    this.state.policy.setText(['flow', i + 1, 'id'], id, true);
    this.state.selectedNode.set(i + 1);
  }

  remove(i: number) {
    this.state.policy.remove(['flow'], i);
    this.state.selectedNode.set(Math.max(0, Math.min(i, this.nodes().length - 2)));
  }
}
