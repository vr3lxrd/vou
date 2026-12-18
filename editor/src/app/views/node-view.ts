import { Component, computed, effect, inject, signal } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { AppState } from '../core/app-state';
import { FlowOps, KIND_ICON, KIND_LABEL } from '../core/flow-ops';
import { Icon } from '../shared/ui/icon';
import { DecisionTableEditor } from './decision-table';
import { ExpressionNodeEditor, RuleEditor, TraceBadge } from './node-editors';
import { NodeCases } from './node-cases';

/** O nó selecionado do flow: cabeçalho (passo, tipo, id editável), editor e casos de teste. */
@Component({
  selector: 'vou-node-view',
  imports: [MatMenuModule, Icon, RuleEditor, ExpressionNodeEditor, DecisionTableEditor, TraceBadge, NodeCases],
  template: `
    @if (ops.current(); as n) {
      <header class="head">
        <span class="step" [attr.aria-label]="'Passo ' + (ops.sel() + 1)">{{ ops.sel() + 1 }}</span>
        <vou-icon class="kind" [name]="icon(n['type'])" />
        <div class="title">
          <input class="id mono" type="text" [value]="n['id']" (input)="idDraft.set($any($event.target).value)" (change)="rename($event)" (keydown.enter)="$any($event.target).blur()"
            [class.invalid]="!!idErr()" aria-label="Id do nó" spellcheck="false" data-testid="node-id" />
          <span class="kind-l">{{ kindLabel(n['type']) }}@if (n['type'] === 'decision_table') { · {{ n['rules']?.length ?? 0 }} {{ n['rules']?.length === 1 ? 'linha' : 'linhas' }} }</span>
        </div>
        @if (n['type'] !== 'decision_table') { <vou-trace-badge [nodeId]="n['id']" /> }
        <span class="grow"></span>
        <button class="icon-btn" [matMenuTriggerFor]="nodeMenu" title="Ações do nó" aria-label="Ações do nó" data-testid="node-menu"><vou-icon name="more_vert" /></button>
        <mat-menu #nodeMenu="matMenu" xPosition="before">
          <button mat-menu-item (click)="ops.move(ops.sel(), ops.sel() - 1)" [disabled]="ops.sel() === 0"><vou-icon name="arrow_upward" /> Mover para cima</button>
          <button mat-menu-item (click)="ops.move(ops.sel(), ops.sel() + 1)" [disabled]="ops.sel() === ops.nodes().length - 1"><vou-icon name="arrow_downward" /> Mover para baixo</button>
          <button mat-menu-item (click)="ops.duplicate(ops.sel())" data-testid="node-dup"><vou-icon name="content_copy" /> Duplicar</button>
          <button mat-menu-item (click)="ops.remove(ops.sel())" data-testid="node-del"><vou-icon name="delete" /> Remover</button>
        </mat-menu>
      </header>
      @if (idErr()) { <div class="msg err" data-testid="node-id-error">{{ idErr() }}</div> }
      @for (d of nodeDiags(); track $index) {
        <div class="msg" [class.err]="d.severity === 'error'" [class.warn]="d.severity === 'warning'">{{ d.message }}</div>
      }
      <div class="body">
        @switch (n['type']) {
          @case ('rule') { <vou-rule-editor [index]="ops.sel()" [node]="n" /> }
          @case ('expression') { <vou-expression-editor [index]="ops.sel()" [node]="n" /> }
          @case ('decision_table') { <vou-decision-table [index]="ops.sel()" [node]="n" /> }
        }
      </div>
      <vou-node-cases [nodeId]="n['id']" [isTable]="n['type'] === 'decision_table'" />
    } @else {
      <div class="empty">
        <p>O flow está vazio.</p>
        <p class="muted">Adicione uma regra, uma tabela de decisão ou uma expressão pelo <b>+</b> do pipeline.</p>
      </div>
    }
  `,
  styles: `
    :host { display: block; max-width: 1100px; }
    .head { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; }
    .step { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: 50%; font-size: 13px; font-weight: 600;
      color: var(--vou-accent); box-shadow: 0 0 0 1.5px var(--vou-accent); background: var(--vou-surface); }
    .kind { color: var(--vou-icon); --vou-icon-size: 20px; }
    .title { display: flex; flex-direction: column; min-width: 0; }
    .id { font-size: 17px; font-weight: 600; border: 1px solid transparent; background: transparent; padding: 1px 6px; margin-left: -7px; border-radius: 6px; width: 26ch; max-width: 100%; color: var(--vou-text-strong); }
    .id:hover { border-color: var(--vou-line); }
    .id:focus { border-color: var(--vou-accent); background: var(--vou-surface); }
    .kind-l { font-size: 12px; color: var(--vou-text); }
    .grow { flex: 1; }
    .msg { font-size: 12px; margin: -6px 0 10px; }
    .body { background: var(--vou-surface); border: 1px solid var(--vou-line); border-radius: var(--vou-radius-lg); padding: 14px 16px; }
    .empty { padding: 40px 8px; } .empty p { margin: 0 0 6px; }
  `,
})
export class NodeView {
  readonly ops = inject(FlowOps);
  private readonly state = inject(AppState);
  readonly idDraft = signal<string | null>(null);
  readonly idErr = computed(() => {
    const id = this.idDraft() ?? String(this.ops.current()?.['id'] ?? '');
    return this.ops.idError(this.ops.sel(), id);
  });

  readonly nodeDiags = computed(() => this.state.diagByPath().get(`flow[${this.ops.sel()}]`) ?? []);

  constructor() {
    effect(() => {
      const f = this.state.focus();
      if (f && f.path[0] === 'flow' && typeof f.path[1] === 'number') this.state.selectedNode.set(f.path[1]);
    });
    // trocar de nó descarta o rascunho do id
    effect(() => {
      this.ops.sel();
      this.idDraft.set(null);
    });
  }

  icon(t: string) {
    return KIND_ICON[t] ?? 'help';
  }
  kindLabel(t: string) {
    return KIND_LABEL[t] ?? t;
  }

  rename(ev: Event) {
    const el = ev.target as HTMLInputElement;
    const err = this.ops.rename(this.ops.sel(), el.value.trim());
    if (err) {
      el.value = this.ops.current()?.['id'] ?? '';
      this.state.notifyError(`Não foi possível renomear: ${err}.`);
    }
    this.idDraft.set(null);
  }
}
