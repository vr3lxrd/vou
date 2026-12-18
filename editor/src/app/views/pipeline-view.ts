import { CdkDragDrop, DragDropModule } from '@angular/cdk/drag-drop';
import { Component, computed, inject } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { AppState } from '../core/app-state';
import { FlowNode, FlowOps, KIND_ICON, KIND_LABEL, nodeEntry, stepIdle, stepText } from '../core/flow-ops';
import { Icon } from '../shared/ui/icon';

/**
 * O flow como pipeline na sidebar: nós numerados (a partir de 1) na ordem de
 * execução, com o ícone do tipo e o resultado de cada passo na simulação.
 */
@Component({
  selector: 'vou-pipeline',
  imports: [DragDropModule, MatMenuModule, Icon],
  template: `
    <div class="head">
      <span class="h" id="pipeline-title">Pipeline</span>
      <button class="icon-btn" [matMenuTriggerFor]="addMenu" title="Adicionar nó" aria-label="Adicionar nó" data-testid="add-node"><vou-icon name="add" /></button>
      <mat-menu #addMenu="matMenu" xPosition="before">
        <button mat-menu-item (click)="ops.add('rule')" data-testid="add-rule"><vou-icon [name]="icons['rule']" /> Regra</button>
        <button mat-menu-item (click)="ops.add('decision_table')" data-testid="add-table"><vou-icon [name]="icons['decision_table']" /> Tabela de decisão</button>
        <button mat-menu-item (click)="ops.add('expression')" data-testid="add-expression"><vou-icon [name]="icons['expression']" /> Expressão</button>
      </mat-menu>
    </div>
    <div class="list" role="group" cdkDropList (cdkDropListDropped)="drop($event)" aria-labelledby="pipeline-title" data-testid="flow-list">
      @for (n of ops.nodes(); track $index; let i = $index) {
        @let e = entry(n);
        <div class="item" cdkDrag cdkDragLockAxis="y" [class.sel]="onFlow() && i === ops.sel()" [class.ran]="!!e && !idle(e)" [class.idle]="!!e && idle(e)">
          <span class="num" cdkDragHandle title="Arraste para reordenar (ou Alt+↑/↓)" [attr.data-testid]="'drag-' + i">
            <span class="n">{{ i + 1 }}</span><vou-icon class="grip" name="drag_indicator" />
          </span>
          <button type="button" class="pick" [attr.aria-current]="onFlow() && i === ops.sel() ? 'step' : null"
            [attr.aria-label]="label(n, i)"
            (click)="ops.select(i)" (keydown)="key($event, i)" [attr.data-testid]="'node-' + i" [attr.data-node-id]="n['id']">
            <vou-icon class="kind" [name]="icon(n)" [attr.title]="kind(n)" />
            <span class="id mono">{{ n['id'] }}</span>
          @if (ops.diagCount(i, 'error'); as c) {
            <span class="dot err" [attr.title]="c + ' erro(s) neste nó'"><vou-icon name="error" /><span class="sr-only">{{ c }} erro(s)</span></span>
          } @else if (ops.diagCount(i, 'warning'); as c) {
            <span class="dot warn" [attr.title]="c + ' aviso(s) neste nó'"><vou-icon name="warning" /><span class="sr-only">{{ c }} aviso(s)</span></span>
          }
            @if (e) { <span class="step mono" [class.dim]="idle(e)" [attr.data-testid]="'step-' + i">{{ step(e) }}</span> }
          </button>
          <span class="ops">
            <button class="icon-btn" (click)="ops.duplicate(i); $event.stopPropagation()" title="Duplicar" [attr.aria-label]="'Duplicar nó ' + n['id']" [attr.data-testid]="'dup-' + i"><vou-icon name="content_copy" /></button>
            <button class="icon-btn danger" (click)="ops.remove(i); $event.stopPropagation()" title="Remover" [attr.aria-label]="'Remover nó ' + n['id']" [attr.data-testid]="'del-' + i"><vou-icon name="delete" /></button>
          </span>
        </div>
      } @empty {
        <div class="empty">Nenhum nó. Use <b>+</b> para adicionar.</div>
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; }
    .head { display: flex; align-items: center; justify-content: space-between; padding: 0 6px 0 12px; height: 32px; }
    .h { font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--vou-text-faint); }
    .list { margin: 0; padding: 0 6px 8px; overflow: auto; min-height: 0; position: relative; }
    .list::before { content: ''; position: absolute; left: 22px; top: 18px; bottom: 26px; width: 1px; background: var(--vou-line); }
    .item { position: relative; display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 4px 0 6px; border-radius: var(--vou-radius); color: var(--vou-text-strong); }
    .pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; height: 100%; padding: 0; border: 0; background: transparent; font: inherit; color: inherit; text-align: left; cursor: pointer; border-radius: 6px; }
    .pick:focus-visible { outline: 2px solid var(--vou-accent); outline-offset: 0; }
    .item:hover { background: var(--vou-hover); }
    .item.sel { background: var(--vou-accent-soft); }
    .num { position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%;
      background: var(--vou-surface); box-shadow: 0 0 0 1px var(--vou-line); font-size: 12px; color: var(--vou-text); cursor: grab; --vou-icon-size: 14px; }
    .item.ran .num { background: var(--vou-success-soft); box-shadow: 0 0 0 1px var(--vou-success); color: var(--vou-success); font-weight: 600; }
    .item.sel .num { background: var(--vou-accent); box-shadow: 0 0 0 1px var(--vou-accent); color: #fff; font-weight: 600; }
    .grip { display: none !important; }
    .item:hover .num .n { display: none; } .item:hover .num .grip { display: inline-flex !important; }
    .kind { color: var(--vou-icon); --vou-icon-size: 16px; }
    .id { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
    .step { flex: none; max-width: 88px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--vou-success); }
    .step.dim { color: var(--vou-text-faint); }
    .dot { display: inline-flex; --vou-icon-size: 15px; } .dot.err { color: var(--vou-danger); } .dot.warn { color: var(--vou-warning); }
    .ops { display: none; gap: 0; }
    .item:hover .ops, .item:focus-within .ops { display: inline-flex; }
    .item:hover .step, .item:has(.ops :focus-visible) .step { display: none; }
    .ops .icon-btn { width: 24px; height: 24px; }
    .empty { padding: 8px 12px; font-size: 12px; color: var(--vou-text); }
    .cdk-drag-preview { box-shadow: var(--vou-shadow-pop); background: var(--vou-surface); border-radius: var(--vou-radius); }
    .cdk-drag-placeholder { opacity: .3; }
    .cdk-drag-animating, .list.cdk-drop-list-dragging .item:not(.cdk-drag-placeholder) { transition: transform 200ms cubic-bezier(0, 0, .2, 1); }
  `,
})
export class PipelineView {
  readonly ops = inject(FlowOps);
  private readonly state = inject(AppState);
  readonly icons = KIND_ICON;
  readonly onFlow = computed(() => this.state.section() === 'flow');

  entry(n: FlowNode) {
    return nodeEntry(this.state.highlight(), n['id']);
  }
  step = stepText;
  idle = stepIdle;
  icon(n: FlowNode) {
    return KIND_ICON[n['type']] ?? 'help';
  }
  kind(n: FlowNode) {
    return KIND_LABEL[n['type']] ?? String(n['type']);
  }

  /** Rótulo acessível do passo: posição, id, tipo, problemas e resultado na simulação. */
  label(n: FlowNode, i: number) {
    const parts = [`Passo ${i + 1}: ${n['id']}`, this.kind(n)];
    const err = this.ops.diagCount(i, 'error');
    const warn = this.ops.diagCount(i, 'warning');
    if (err) parts.push(`${err} erro(s)`);
    else if (warn) parts.push(`${warn} aviso(s)`);
    const e = this.entry(n);
    if (e) parts.push(`simulação: ${this.step(e)}`);
    return parts.join(', ');
  }

  drop(ev: CdkDragDrop<unknown>) {
    this.ops.move(ev.previousIndex, ev.currentIndex);
  }

  /** Teclado: Enter/Espaço abre (botão nativo), ↑/↓ navega, Alt+↑/↓ reordena. */
  key(ev: KeyboardEvent, i: number) {
    const el = ev.currentTarget as HTMLElement;
    // os itens são rastreados pelo índice: o elemento j já existe, mesmo depois de mover
    const focus = (j: number) => (el.closest('.list')?.querySelector(`[data-testid="node-${j}"]`) as HTMLElement | null)?.focus();
    if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      const j = i + (ev.key === 'ArrowUp' ? -1 : 1);
      if (j < 0 || j >= this.ops.nodes().length) return;
      if (ev.altKey) this.ops.move(i, j);
      focus(j);
    }
  }
}
