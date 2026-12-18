import { Icon } from '../shared/ui/icon';
import { Button } from '../shared/ui/button';
import { Component, computed, inject, input } from '@angular/core';
import { AppState } from '../core/app-state';
import { Path, viewText } from '../core/doc-store';
import { formatPath } from '../core/path';
import { ExpressionInput } from '../shared/cel/expression-input';

/** Lista de atribuições `alvo → expressão` (then / else / set). */
@Component({
  selector: 'vou-assign-list',
  imports: [ExpressionInput, Icon, Button],
  template: `
    @for (t of targets(); track t) {
      <div class="a" [attr.data-testid]="'assign-' + t">
        <select [attr.data-testid]="'target-' + t" [attr.aria-label]="'Alvo da atribuição ' + t" (change)="retarget(t, $any($event.target).value)" [class.invalid]="bad(t)">
          @for (o of options(t); track o) { <option [value]="o" [selected]="o === t">{{ o }}</option> }
        </select>
        <span class="eq">=</span>
        <vou-expr [value]="text(data()[t])" (valueChange)="state.policy.setText(path().concat([t]), $event)"
          [diagnostics]="diags(t)" [testId]="'expr-' + t" placeholder="expressão" />
        <button class="icon-btn danger" (click)="remove(t)" title="Remover atribuição" [attr.aria-label]="'Remover atribuição de ' + t" [attr.data-testid]="'remove-assign-' + t"><vou-icon name="close" /></button>
      </div>
      @for (d of diags(t); track d.message) {
        <div class="msg" [class.err]="d.severity === 'error'" [class.warn]="d.severity === 'warning'">{{ d.message }}</div>
      }
    }
    <button vou-button size="small" variant="ghost" icon="add" (click)="add()" [attr.data-testid]="'add-assign-' + label()">Atribuição</button>
  `,
  styles: `
    :host { display: block; }
    .a { display: grid; grid-template-columns: minmax(150px, 220px) 14px minmax(0, 1fr) 28px; gap: 6px; align-items: center; margin-bottom: 6px; }
    .eq { text-align: center; color: var(--vou-text-faint); }
    .msg { font-size: 12px; margin: -2px 0 6px 0; padding-left: calc(min(220px, 30%) + 26px); }
    select { font-family: var(--vou-mono); font-size: 13px; }
  `,
})
export class AssignList {
  readonly state = inject(AppState);
  readonly path = input.required<Path>();
  readonly data = input.required<Record<string, string>>();
  readonly label = input('');
  readonly text = viewText;

  readonly targets = computed(() => Object.keys(this.data() ?? {}));

  options(current: string): string[] {
    const c = this.state.contract().filter((f) => f.ns !== 'input').map((f) => `${f.ns}.${f.name}`);
    return c.includes(current) ? c : [current, ...c];
  }

  bad(t: string) {
    return this.diags(t).some((d) => d.severity === 'error');
  }

  diags(t: string) {
    return this.state.diagByPath().get(formatPath(this.path().concat([t]))) ?? [];
  }

  retarget(old: string, to: string) {
    if (to === old) return;
    if (this.targets().includes(to)) {
      this.state.notifyError(`${to} já é atribuído neste bloco.`);
      return;
    }
    this.state.policy.renameKey(this.path(), old, to);
  }

  remove(t: string) {
    this.state.policy.deleteKey(this.path(), t);
  }

  add() {
    const used = new Set(this.targets());
    const free = this.state.contract().find((f) => f.ns !== 'input' && !used.has(`${f.ns}.${f.name}`));
    if (!free) {
      this.state.notifyError('Todos os alvos já estão atribuídos neste bloco.');
      return;
    }
    this.state.policy.setKey(this.path(), `${free.ns}.${free.name}`, defaultFor(free.type));
  }
}

/** Valor inicial de uma atribuição conforme o tipo do alvo. */
export function defaultFor(type: string): string | number | boolean {
  switch (type) {
    case 'bool':
      return false;
    case 'string':
    case 'enum':
      return '""';
    default:
      return 0;
  }
}
