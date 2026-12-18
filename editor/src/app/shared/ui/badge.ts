import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from './icon';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'danger' | 'warning';

/** Pílula de status: sempre texto (e ícone opcional), nunca só cor. */
@Component({
  selector: 'vou-badge',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-tone]': 'tone()' },
  template: `@if (icon()) { <vou-icon [name]="icon()!" /> }<ng-content />`,
  styles: `
    :host { display: inline-flex; flex: none; align-items: center; gap: 4px; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px; font-weight: 500;
      line-height: 1; white-space: nowrap; background: var(--vou-line-faint); color: var(--vou-text); --vou-icon-size: 14px;
      transition: background-color .2s ease, color .2s ease; }
    :host:has(vou-icon) { padding-left: 6px; }
    :host([data-tone='accent']) { background: var(--vou-accent-soft); color: var(--vou-accent); }
    :host([data-tone='success']) { background: var(--vou-success-soft); color: var(--vou-success); }
    :host([data-tone='danger']) { background: var(--vou-danger-soft); color: var(--vou-danger); }
    :host([data-tone='warning']) { background: var(--vou-warning-soft); color: var(--vou-warning); }
  `,
})
export class Badge {
  readonly tone = input<BadgeTone>('neutral');
  readonly icon = input<string>();
}
