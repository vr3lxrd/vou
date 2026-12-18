import { Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { AppState } from '../core/app-state';
import { Icon } from '../shared/ui/icon';

const MIN_H = 96;
const HEIGHT_KEY = 'vou.problemsHeight';

/** Painel de problemas: recolhível (⌘J) e redimensionável pela borda de cima. */
@Component({
  selector: 'vou-validation-panel',
  imports: [Icon],
  host: { '[style.height.px]': 'height()', '[class.auto]': 'height() === null', role: 'region', 'aria-label': 'Problemas', 'data-testid': 'problems-panel' },
  template: `
    <div class="grip" (pointerdown)="startResize($event)" (keydown)="keyResize($event)" tabindex="0" role="separator" aria-orientation="horizontal"
      aria-label="Redimensionar painel de problemas" [attr.aria-valuenow]="shown()" [attr.aria-valuemin]="minH" [attr.aria-valuemax]="maxH()"></div>
    <header class="head" data-testid="validation-summary">
      <h2>Problemas</h2>
      <span class="c" [class.err]="state.errorCount() > 0"><b data-testid="error-count">{{ state.errorCount() }}</b> {{ state.errorCount() === 1 ? 'erro' : 'erros' }}</span>
      <span class="c" [class.warn]="state.warningCount() > 0"><b data-testid="warning-count">{{ state.warningCount() }}</b> {{ state.warningCount() === 1 ? 'aviso' : 'avisos' }}</span>
      @if (state.checking()) { <span class="muted">validando…</span> }
      @if (state.engineError()) { <span class="err" data-testid="engine-error">{{ state.engineError() }}</span> }
      <span class="grow"></span>
      <button class="icon-btn" (click)="state.problemsOpen.set(false)" title="Fechar (⌘J)" aria-label="Fechar painel de problemas" data-testid="problems-close"><vou-icon name="close" /></button>
    </header>
    <div class="list" data-testid="diagnostics">
      @for (d of state.diagnostics(); track $index) {
        <button class="d" [class.e]="d.severity === 'error'" [class.w]="d.severity === 'warning'" (click)="state.navigateTo(d.path || '')"
          [attr.data-testid]="'diag-' + $index" [attr.data-path]="d.path" [attr.data-code]="d.code">
          <span class="sev"><vou-icon [name]="d.severity === 'error' ? 'error' : 'warning'" /><span class="sr-only">{{ d.severity === 'error' ? 'erro' : 'aviso' }}</span></span>
          <span class="msg">{{ d.message }}</span>
          <span class="loc mono">{{ d.nodeId ? d.nodeId + ' · ' : '' }}{{ d.path }}{{ d.line ? ' · L' + d.line : '' }}</span>
        </button>
      } @empty {
        <div class="ok"><vou-icon name="check_circle" /> Nenhum problema encontrado.</div>
      }
    </div>
  `,
  styles: `
    :host(.auto) { max-height: 40vh; }
    :host { position: relative; display: flex; flex-direction: column; min-height: 0; background: var(--vou-surface); border-top: 1px solid var(--vou-line); }
    .grip { position: absolute; left: 0; right: 0; top: -4px; height: 8px; cursor: ns-resize; z-index: 2; }
    .grip:hover, .grip:focus-visible { background: linear-gradient(transparent 3px, var(--vou-accent) 3px, var(--vou-accent) 5px, transparent 5px); outline: none; }
    .head { display: flex; align-items: center; gap: 14px; height: 36px; padding: 0 8px 0 16px; border-bottom: 1px solid var(--vou-line-faint); flex: none; font-size: 13px; }
    h2 { margin: 0; font-size: 13px; font-weight: 600; }
    .c { color: var(--vou-text); } .c.err { color: var(--vou-danger); } .c.warn { color: var(--vou-warning); }
    .grow { flex: 1; }
    .list { overflow: auto; flex: 1; min-height: 0; }
    .d { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--vou-line-faint); background: transparent; padding: 6px 16px; cursor: pointer; font: inherit; font-size: 13px; color: var(--vou-text-strong); }
    .d:hover { background: var(--vou-hover); }
    .sev { display: inline-flex; --vou-icon-size: 16px; }
    .e .sev { color: var(--vou-danger); } .w .sev { color: var(--vou-warning); }
    .msg { flex: 1; }
    .loc { color: var(--vou-text); font-size: 12px; white-space: nowrap; }
    .ok { display: flex; align-items: center; gap: 6px; padding: 10px 16px; color: var(--vou-success); font-size: 13px; --vou-icon-size: 16px; }
  `,
})
export class ValidationPanel {
  readonly state = inject(AppState);
  /** Altura escolhida pelo usuário; sem escolha, acompanha o conteúdo até 40vh. */
  readonly height = signal<number | null>(Number(localStorage.getItem(HEIGHT_KEY)) || null);
  /** Altura exibida (medida), para o separador acessível. */
  readonly shown = signal(0);
  readonly minH = MIN_H;
  readonly maxH = () => Math.max(MIN_H, window.innerHeight - 200);
  private readonly host = inject(ElementRef<HTMLElement>);

  constructor() {
    const ro = new ResizeObserver(() => this.shown.set(Math.round(this.host.nativeElement.getBoundingClientRect().height)));
    ro.observe(this.host.nativeElement);
    inject(DestroyRef).onDestroy(() => ro.disconnect());
  }

  private setHeight(h: number) {
    const max = this.maxH();
    this.height.set(Math.round(Math.min(max, Math.max(MIN_H, h))));
    localStorage.setItem(HEIGHT_KEY, String(this.height()));
  }

  startResize(ev: PointerEvent) {
    ev.preventDefault();
    const y0 = ev.clientY;
    const h0 = this.height() ?? (ev.currentTarget as HTMLElement).parentElement!.getBoundingClientRect().height;
    const move = (e: PointerEvent) => this.setHeight(h0 + (y0 - e.clientY));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  keyResize(ev: KeyboardEvent) {
    if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
    ev.preventDefault();
    const h0 = this.height() ?? (ev.currentTarget as HTMLElement).parentElement!.getBoundingClientRect().height;
    this.setHeight(h0 + (ev.key === 'ArrowUp' ? 24 : -24));
  }
}
