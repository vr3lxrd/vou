import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface SegmentOption {
  value: string;
  label: string;
  /** Dica (title), ex.: o valor YAML por trás do rótulo. */
  hint?: string;
}

/**
 * Controle segmentado (grupo de opções exclusivas, de 2 a 4). `role="radiogroup"`,
 * com ←/→ movendo a escolha, como num grupo de rádio nativo.
 */
@Component({
  selector: 'vou-segmented',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'radiogroup', '[attr.aria-label]': 'label()', '[attr.data-value]': 'value()', '(keydown)': 'onKey($event)' },
  template: `
    @for (o of options(); track o.value; let i = $index) {
      <button type="button" role="radio" class="seg" [class.on]="o.value === value()" [attr.aria-checked]="o.value === value()"
        [attr.tabindex]="o.value === value() || (index() < 0 && i === 0) ? 0 : -1" [attr.title]="o.hint ?? null"
        [attr.data-testid]="testId() ? testId() + '-' + o.value : null" [disabled]="disabled()" (click)="pick(o.value)">{{ o.label }}</button>
    }
  `,
  styles: `
    :host { display: inline-grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; padding: 2px; border-radius: 8px; background: var(--vou-line-faint); flex: none; }
    .seg { font: inherit; font-size: 12.5px; height: 26px; padding: 0 12px; border: 0; border-radius: 6px; background: transparent; color: var(--vou-text); cursor: pointer; white-space: nowrap;
      transition: background-color .15s ease, color .15s ease, box-shadow .15s ease; }
    .seg:hover:not(:disabled):not(.on) { color: var(--vou-text-strong); }
    .seg.on { background: var(--vou-surface); color: var(--vou-text-strong); font-weight: 500; box-shadow: 0 0 0 1px var(--vou-line), 0 1px 2px rgba(16, 24, 40, .06); }
    .seg:disabled { cursor: default; opacity: .5; }
  `,
})
export class Segmented {
  readonly options = input.required<SegmentOption[]>();
  readonly value = input<string | undefined>();
  readonly label = input<string>('');
  readonly disabled = input(false);
  /** Prefixo dos data-testid de cada opção (`<testId>-<valor>`). */
  readonly testId = input<string>('');
  readonly valueChange = output<string>();

  readonly index = computed(() => this.options().findIndex((o) => o.value === this.value()));

  pick(v: string) {
    if (v !== this.value()) this.valueChange.emit(v);
  }

  onKey(ev: KeyboardEvent) {
    if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
    ev.preventDefault();
    const n = this.options().length;
    const i = Math.max(0, this.index());
    const next = this.options()[(i + (ev.key === 'ArrowRight' ? 1 : n - 1)) % n];
    this.pick(next.value);
    setTimeout(() => ((ev.currentTarget as HTMLElement | null)?.querySelector('.seg.on') as HTMLElement | null)?.focus(), 0);
  }
}
