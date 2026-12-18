import { Component, computed, inject } from '@angular/core';
import { AppState } from '../core/app-state';
import { ROUNDING_MODES } from '../core/models';

@Component({
  selector: 'vou-meta-view',
  template: `
    <section class="card">
      <h3>Política</h3>
      <div class="grid">
        <label title="metadata.product">Produto
          <input type="text" [value]="meta()['product'] ?? ''" (input)="set('product', $any($event.target).value)"
            [class.invalid]="bad('metadata.product')" data-testid="meta-product" />
          <small class="err">{{ msg('metadata.product') }}</small>
        </label>
        <label title="metadata.version">Versão
          <input type="text" [value]="meta()['version'] ?? ''" (input)="set('version', $any($event.target).value)"
            [class.invalid]="bad('metadata.version')" data-testid="meta-version" />
          <small class="err">{{ msg('metadata.version') }}</small>
        </label>
        <label class="wide" title="metadata.description">Descrição
          <input type="text" [value]="meta()['description'] ?? ''" (input)="set('description', $any($event.target).value)" data-testid="meta-description" />
        </label>
        <label title="rounding">Arredondamento
          <select [value]="root()['rounding'] ?? ''" (change)="top('rounding', $any($event.target).value)"
            [class.invalid]="bad('rounding')" data-testid="meta-rounding">
            <option value="" disabled>—</option>
            @for (m of modes; track m) { <option [value]="m" [selected]="root()['rounding'] === m">{{ m }}</option> }
          </select>
          <small class="err">{{ msg('rounding') }}</small>
        </label>
        <label title="on_unresolved">Saída não atribuída
          <select [value]="root()['on_unresolved'] ?? ''" (change)="top('on_unresolved', $any($event.target).value)"
            [class.invalid]="bad('on_unresolved')" data-testid="meta-on-unresolved">
            <option value="" disabled>—</option>
            @for (m of unresolved; track m) { <option [value]="m" [selected]="root()['on_unresolved'] === m">{{ m === 'default' ? 'usar o padrão (default)' : 'devolver erro 422 (error)' }}</option> }
          </select>
          <small class="err">{{ msg('on_unresolved') }}</small>
        </label>
      </div>
      <p class="hint">
        <b>rounding</b> é obrigatório e não tem padrão: <code>half_up</code> (0,125→0,13), <code>half_even</code> (0,125→0,12) ou <code>down</code> (truncamento).
        <b>on_unresolved</b>: <code>default</code> preenche outputs não atribuídos com o <code>default</code>; <code>error</code> devolve 422.
      </p>
    </section>
  `,
  styles: `
    .card { background: var(--vou-surface); border: 1px solid var(--vou-line); border-radius: var(--vou-radius-lg); padding: 12px 16px 14px; margin-bottom: 14px; }
    h3 { margin: 0 0 10px; font-size: 14px; font-weight: 600; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; }
    .wide { grid-column: 1 / -1; }
    label { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: var(--vou-muted); }
    input, select { color: var(--vou-text-strong); }
    .hint { margin: 10px 0 0; }
  `,
})
export class MetaView {
  private readonly state = inject(AppState);
  readonly modes = ROUNDING_MODES;
  readonly unresolved = ['default', 'error'];
  readonly root = computed(() => this.state.policy.view() as Record<string, string | undefined>);
  readonly meta = computed(() => (this.state.policy.view()['metadata'] ?? {}) as Record<string, string | undefined>);

  bad(path: string) {
    return (this.state.diagByPath().get(path) ?? []).some((d) => d.severity === 'error');
  }
  msg(path: string) {
    return (this.state.diagByPath().get(path) ?? []).map((d) => d.message).join('; ');
  }
  set(key: string, v: string) {
    if (key === 'description' && v === '') this.state.policy.delete(['metadata', key]);
    else this.state.policy.setText(['metadata', key], v, true);
  }
  top(key: string, v: string) {
    this.state.policy.setText([key], v, true);
  }
}
