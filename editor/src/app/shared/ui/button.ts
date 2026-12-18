import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from './icon';

/**
 * Botão do editor, aplicado sobre um `<button>` nativo (mantém disabled,
 * click, foco e data-testid): `<button vou-button variant="primary" icon="add">`.
 */
@Component({
  selector: 'button[vou-button], a[vou-button]',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'vou-button', '[attr.data-variant]': 'variant()', '[attr.data-size]': 'size()' },
  template: `@if (icon()) { <vou-icon [name]="icon()!" /> }<ng-content />`,
  styles: `
    :host { font: inherit; display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px;
      border: 1px solid transparent; border-radius: var(--vou-radius); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer;
      text-decoration: none; transition: background-color .12s ease, border-color .12s ease, color .12s ease; --vou-icon-size: 16px; }
    :host([data-size='small']) { height: 26px; padding: 0 8px; font-size: 12px; gap: 4px; }
    :host:has(vou-icon) { padding-left: 8px; }
    :host([data-size='small']):has(vou-icon) { padding-left: 6px; }
    :host([data-variant='primary']) { background: var(--vou-accent); color: #fff; }
    :host([data-variant='primary']:hover:not(:disabled)) { background: var(--vou-accent-hover); }
    :host([data-variant='secondary']) { background: var(--vou-surface); color: var(--vou-text-strong); border-color: var(--vou-line); }
    :host([data-variant='secondary']:hover:not(:disabled)) { background: var(--vou-hover); }
    :host([data-variant='ghost']) { background: transparent; color: var(--vou-text-strong); }
    :host([data-variant='ghost']:hover:not(:disabled)) { background: var(--vou-line-faint); }
    :host(:disabled) { opacity: .45; cursor: default; }
    :host([data-variant='primary']:disabled) { opacity: 1; background: var(--vou-line); color: var(--vou-text-faint); }
  `,
})
export class Button {
  readonly variant = input<'primary' | 'secondary' | 'ghost'>('secondary');
  readonly size = input<'small' | 'medium'>('medium');
  /** Ícone do Material Symbols antes do rótulo. */
  readonly icon = input<string>();
}
