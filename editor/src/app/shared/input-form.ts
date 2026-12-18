import { Component, computed, input, output, signal } from '@angular/core';
import { ContractField } from '../core/models';
import { Segmented } from './ui/segmented';

export type FormValues = Record<string, string | boolean | undefined>;

const NUM_RE = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

/** Monta o JSON do input sem converter decimais para float. */
export function inputJson(fields: ContractField[], values: FormValues): string {
  const parts: string[] = [];
  for (const f of fields) {
    const v = values[f.name];
    if (v === undefined || v === '') continue;
    let lit: string;
    if (f.type === 'bool') lit = v === true || v === 'true' ? 'true' : 'false';
    else if (f.type === 'int' || f.type === 'decimal') lit = NUM_RE.test(String(v)) ? String(v) : JSON.stringify(String(v));
    else lit = JSON.stringify(String(v));
    parts.push(`${JSON.stringify(f.name)}: ${lit}`);
  }
  return `{${parts.join(', ')}}`;
}

/**
 * Formulário gerado do contrato de inputs: bool = interruptor, enum = lista,
 * int/decimal = campo numérico em texto exato, string = texto. Alterna para um
 * editor JSON.
 */
@Component({
  selector: 'vou-input-form',
  imports: [Segmented],
  host: { '[class.stack]': "layout() === 'stack'" },
    template: `
    <div class="head row">
      <strong class="ttl">{{ title() }}</strong>
      <span class="grow"></span>
      <button class="btn small" (click)="toggleJson()" [attr.aria-pressed]="jsonMode()" data-testid="toggle-json">{{ jsonMode() ? 'Formulário' : 'JSON' }}</button>
    </div>
    @if (jsonMode()) {
      <textarea class="json mono" rows="6" [value]="jsonText()" (input)="onJson($any($event.target).value)" data-testid="input-json"></textarea>
      @if (jsonError()) { <div class="err" data-testid="json-error">{{ jsonError() }}</div> }
    } @else {
      <div class="grid">
        @for (f of fields(); track f.name) {
          <label [attr.data-testid]="'field-' + f.name">
            <span class="lbl">{{ f.name }}@if (f.required) {<b class="err" title="obrigatório"> *</b>} <span class="muted t">{{ f.type }}</span></span>
            @switch (f.type) {
              @case ('bool') {
                <input type="checkbox" [checked]="values()[f.name] === true" (change)="set(f.name, $any($event.target).checked)" [attr.data-testid]="prefix() + f.name" />
              }
              @case ('enum') {
                @if (segmented() && (f.values?.length ?? 0) <= 4 && (f.values?.length ?? 0) > 1) {
                  <vou-segmented [options]="seg(f)" [value]="$any(values()[f.name])" [label]="f.name" (valueChange)="set(f.name, $event)"
                    [testId]="prefix() + f.name" [attr.data-testid]="prefix() + f.name" />
                } @else {
                <select (change)="set(f.name, $any($event.target).value)" [attr.data-testid]="prefix() + f.name">
                  <option value="" [selected]="!values()[f.name]">—</option>
                  @for (v of f.values ?? []; track v) { <option [value]="v" [selected]="values()[f.name] === v">{{ v }}</option> }
                </select>
                }
              }
              @default {
                <input type="text" [value]="values()[f.name] ?? ''" (input)="set(f.name, $any($event.target).value)"
                  [class.invalid]="invalid(f) || !!errors()[f.name]" [attr.inputmode]="f.type === 'string' ? 'text' : 'decimal'" [attr.data-testid]="prefix() + f.name" />
              }
            }
            @if (errors()[f.name]; as m) { <small class="err" [attr.data-testid]="prefix() + f.name + '-error'">{{ m }}</small> }
          </label>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .head { margin-bottom: 6px; }
    .grow { flex: 1; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px 12px; }
    :host(.stack) .grid { grid-template-columns: minmax(0, 1fr); gap: 10px; }
    :host(.stack) .ttl { font-size: 12px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--vou-text-faint); }
    :host(.stack) vou-segmented { width: 100%; }
    small.err { font-size: 12px; }
    label { display: flex; flex-direction: column; gap: 2px; }
    .lbl { font-size: 12px; color: var(--vou-muted); }
    .t { font-size: 12px; }
    textarea.json { width: 100%; }
    input[type=text], select { width: 100%; }
  `,
})
export class InputForm {
  readonly fields = input.required<ContractField[]>();
  readonly values = input.required<FormValues>();
  readonly title = input('Input');
  /** prefixo dos data-testid dos campos (distingue simulador e casos de teste). */
  readonly prefix = input('in-');
  /** Mensagens por campo (violações devolvidas pelo motor). */
  readonly errors = input<Record<string, string>>({});
  /** grid (várias colunas) ou stack (uma coluna, para o inspector). */
  readonly layout = input<'grid' | 'stack'>('grid');
  /** Enum de até 4 valores vira controle segmentado. */
  readonly segmented = input(false);

  seg(f: ContractField) {
    return (f.values ?? []).map((v) => ({ value: v, label: v }));
  }
  readonly changed = output<{ name: string; value: string | boolean | undefined }>();
  readonly replaceAll = output<FormValues>();

  readonly jsonMode = signal(false);
  readonly jsonError = signal('');
  private readonly rawJson = signal<string | null>(null);
  readonly jsonText = computed(() => this.rawJson() ?? inputJson(this.fields(), this.values()));

  invalid(f: ContractField): boolean {
    const v = this.values()[f.name];
    return (f.type === 'int' || f.type === 'decimal') && typeof v === 'string' && v !== '' && !NUM_RE.test(v);
  }

  set(name: string, value: string | boolean | undefined) {
    this.changed.emit({ name, value: value === '' ? undefined : value });
  }

  toggleJson() {
    this.rawJson.set(null);
    this.jsonError.set('');
    this.jsonMode.update((v) => !v);
  }

  onJson(text: string) {
    this.rawJson.set(text);
    try {
      const obj = parseTextual(text);
      this.jsonError.set('');
      this.replaceAll.emit(obj);
    } catch (e) {
      this.jsonError.set('JSON inválido: ' + (e as Error).message);
    }
  }
}

/** Lê um objeto JSON mantendo o texto exato dos números. */
export function parseTextual(text: string): FormValues {
  const quoted = text.replace(/("(?:[^"\\]|\\.)*")|(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/g, (m, s, n) => (s ? s : JSON.stringify(n)));
  const o = JSON.parse(quoted);
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('esperado um objeto');
  const out: FormValues = {};
  for (const [k, v] of Object.entries(o)) out[k] = typeof v === 'boolean' ? v : String(v);
  return out;
}
