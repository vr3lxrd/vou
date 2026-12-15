import { Component, inject } from '@angular/core';
import { AppState } from '../core/app-state';

@Component({
  selector: 'vou-validation-panel',
  template: `
    <div class="sum row" data-testid="validation-summary">
      <span class="err"><b data-testid="error-count">{{ state.errorCount() }}</b> erro(s)</span>
      <span class="warn"><b data-testid="warning-count">{{ state.warningCount() }}</b> aviso(s)</span>
      @if (state.checking()) { <span class="muted">validando…</span> }
      @if (state.engineError()) { <span class="err" data-testid="engine-error">{{ state.engineError() }}</span> }
    </div>
    <div class="list" data-testid="diagnostics">
      @for (d of state.diagnostics(); track $index) {
        <button class="d" [class.e]="d.severity === 'error'" [class.w]="d.severity === 'warning'" (click)="state.navigateTo(d.path || '')"
          [attr.data-testid]="'diag-' + $index" [attr.data-path]="d.path" [attr.data-code]="d.code">
          <span class="sev">{{ d.severity === 'error' ? '●' : '▲' }}</span>
          <span class="msg">{{ d.message }}</span>
          <span class="loc mono">{{ d.nodeId ? d.nodeId + ' · ' : '' }}{{ d.path }}{{ d.line ? ' · L' + d.line : '' }}</span>
        </button>
      } @empty {
        <div class="ok">{{ state.policy.loaded() ? 'Nenhum problema encontrado.' : 'Abra ou crie uma política.' }}</div>
      }
    </div>
  `,
  styles: `
    .sum { padding: 4px 10px; gap: 14px; border-bottom: 1px solid var(--vou-border); }
    .list { overflow: auto; max-height: 100%; }
    .d { display: flex; gap: 8px; width: 100%; text-align: left; border: 0; border-bottom: 1px solid #eef0f3; background: #fff; padding: 4px 10px; cursor: pointer; font: inherit; }
    .d:hover { background: #f1f4f8; }
    .e .sev { color: var(--vou-error); } .w .sev { color: var(--vou-warn); }
    .msg { flex: 1; }
    .loc { color: var(--vou-muted); font-size: 11px; white-space: nowrap; }
    .ok { padding: 8px 10px; color: var(--vou-muted); }
  `,
})
export class ValidationPanel {
  readonly state = inject(AppState);
}
