import { Icon } from '../shared/ui/icon';
import { Component, effect, inject } from '@angular/core';
import { AppState } from '../core/app-state';
import { MetaView } from './meta-view';
import { Button } from '../shared/ui/button';
import { viewText } from '../core/doc-store';
import { FIELD_TYPES, Ns, ROUNDING_MODES } from '../core/models';

type Section = 'inputs' | 'vars' | 'outputs';
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const TYPE_LABEL: Record<string, string> = { int: 'inteiro', decimal: 'decimal', string: 'texto', bool: 'booleano', enum: 'lista (enum)' };

@Component({
  selector: 'vou-contracts-view',
  imports: [Icon, MetaView, Button],
  template: `
    <vou-meta-view />
    @for (sec of sections; track sec.key) {
      <section class="card" [attr.data-testid]="'contract-' + sec.key" [attr.aria-labelledby]="'h-' + sec.key">
        <div class="head">
          <h3 [id]="'h-' + sec.key">{{ sec.title }} <span class="key mono">{{ sec.key }}</span></h3>
          <span class="desc">{{ sec.desc }}</span>
          <span class="grow"></span>
          <button vou-button size="small" variant="ghost" icon="add" (click)="add(sec.key)" [attr.data-testid]="'add-' + sec.key">{{ sec.single }}</button>
        </div>
        @if (names(sec.key).length === 0) { <p class="muted empty">Nenhum campo.</p> }
        @else {
          <ul class="fields">
            @for (name of names(sec.key); track name) {
              @let f = field(sec.key, name);
              @let t = f['type'];
              <li class="f" [id]="'contract-' + sec.key + '-' + name" [class.rowbad]="bad(sec.key + '.' + name)">
                <div class="line">
                  <input type="text" class="nm mono" [value]="name" (change)="rename(sec.key, name, $event)" [attr.aria-label]="'Nome do campo ' + name" spellcheck="false" [attr.data-testid]="'name-' + sec.key + '-' + name" />
                  <select class="ty" (change)="setType(sec.key, name, $any($event.target).value)" [attr.aria-label]="'Tipo de ' + name" [attr.data-testid]="'type-' + sec.key + '-' + name">
                    @for (ty of types; track ty) { <option [value]="ty" [selected]="t === ty">{{ typeLabel(ty) }}</option> }
                  </select>
                  @if (sec.key === 'inputs') {
                    <label class="chk" title="required"><input type="checkbox" [checked]="f['required'] !== false" (change)="setRequired(name, $any($event.target).checked)" [attr.data-testid]="'required-' + name" /> obrigatório</label>
                  }
                  <span class="grow"></span>
                  <button class="icon-btn danger" (click)="remove(sec.key, name)" title="Remover" [attr.aria-label]="'Remover ' + name" [attr.data-testid]="'remove-' + sec.key + '-' + name"><vou-icon name="delete" /></button>
                </div>
                <div class="opts">
                  @if (t === 'enum') {
                    <label class="o wide" title="values">Valores
                      <input type="text" [value]="valuesText(f)" (change)="setValues(sec.key, name, $any($event.target).value)" placeholder="a, b, c" [class.invalid]="bad(sec.key + '.' + name + '.values')" [attr.data-testid]="'values-' + sec.key + '-' + name" />
                    </label>
                  }
                  @if (sec.key === 'inputs' && (t === 'int' || t === 'decimal')) {
                    <label class="o" title="min">Mínimo
                      <input type="text" class="num" [value]="f['min'] ?? ''" (input)="setAttr(sec.key, name, 'min', $any($event.target).value)" [class.invalid]="bad(sec.key + '.' + name + '.min')" [attr.data-testid]="'min-' + name" />
                    </label>
                    <label class="o" title="max">Máximo
                      <input type="text" class="num" [value]="f['max'] ?? ''" (input)="setAttr(sec.key, name, 'max', $any($event.target).value)" [attr.data-testid]="'max-' + name" />
                    </label>
                  }
                  <label class="o" title="default">Padrão
                    <input type="text" class="num" [value]="text(f['default'])" (input)="setDefault(sec.key, name, $any($event.target).value)" [class.invalid]="bad(sec.key + '.' + name + '.default')" [attr.data-testid]="'default-' + sec.key + '-' + name" />
                  </label>
                  @if (sec.key === 'outputs' && t === 'decimal') {
                    <label class="o" title="scale">Casas decimais
                      <input type="text" class="num" [value]="f['scale'] ?? ''" (input)="setAttr(sec.key, name, 'scale', $any($event.target).value)" [class.invalid]="bad(sec.key + '.' + name + '.scale')" [attr.data-testid]="'scale-' + name" />
                    </label>
                    <label class="o" title="rounding">Arredondamento
                      <select (change)="setAttr(sec.key, name, 'rounding', $any($event.target).value, true)" [attr.data-testid]="'rounding-' + name">
                        <option value="" [selected]="!f['rounding']">o da política</option>
                        @for (m of modes; track m) { <option [value]="m" [selected]="f['rounding'] === m">{{ m }}</option> }
                      </select>
                    </label>
                  }
                </div>
                @if (rowMsgs(sec.key, name); as msgs) {
                  @if (msgs.length) { <div class="msg err">{{ msgs.join(' · ') }}</div> }
                }
              </li>
            }
          </ul>
        }
      </section>
    }
  `,
  styles: `
    :host { display: block; max-width: 980px; }
    .card { background: var(--vou-surface); border: 1px solid var(--vou-line); border-radius: var(--vou-radius-lg); margin-bottom: 14px; }
    .head { display: flex; align-items: baseline; gap: 10px; padding: 10px 12px 8px 16px; border-bottom: 1px solid var(--vou-line-faint); }
    h3 { margin: 0; font-size: 14px; font-weight: 600; }
    .key { font-size: 12px; font-weight: 400; color: var(--vou-text-faint); margin-left: 4px; }
    .desc { font-size: 12px; color: var(--vou-text); }
    .grow { flex: 1; }
    .empty { margin: 0; padding: 10px 16px; font-size: 13px; }
    .fields { list-style: none; margin: 0; padding: 0; }
    .f { padding: 10px 12px 10px 16px; }
    .f + .f { border-top: 1px solid var(--vou-line-faint); }
    .f.rowbad { background: color-mix(in srgb, var(--vou-danger-soft) 60%, transparent); }
    .line { display: flex; align-items: center; gap: 8px; }
    .nm { width: 200px; font-weight: 600; }
    .ty { width: 120px; }
    .chk { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; color: var(--vou-text); }
    .opts { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-top: 8px; }
    .o { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--vou-text); }
    .o input.num { width: 120px; }
    .o.wide input { width: 260px; }
    .msg { font-size: 12px; margin-top: 6px; }
  `,
})
export class ContractsView {
  private readonly state = inject(AppState);
  readonly types = FIELD_TYPES;
  readonly modes = ROUNDING_MODES;
  readonly text = viewText;
  readonly sections: { key: Section; ns: Ns; title: string; single: string; desc: string }[] = [
    { key: 'inputs', ns: 'input', title: 'Entradas', single: 'Entrada', desc: 'o que quem chama a política envia' },
    { key: 'vars', ns: 'var', title: 'Variáveis', single: 'Variável', desc: 'valores intermediários do flow' },
    { key: 'outputs', ns: 'output', title: 'Saídas', single: 'Saída', desc: 'a decisão devolvida' },
  ];

  typeLabel(t: string) {
    return TYPE_LABEL[t] ?? t;
  }

  constructor() {
    // foco pedido pelo painel de validação: rola até a linha do campo
    effect(() => {
      const f = this.state.focus();
      if (!f || this.state.section() !== 'contracts' || !['inputs', 'vars', 'outputs'].includes(String(f.path[0]))) return;
      setTimeout(() => {
        const row = document.getElementById(`contract-${f.path[0]}-${f.path[1]}`);
        row?.scrollIntoView({ block: 'center' });
        (row?.querySelector('input,select') as HTMLElement | null)?.focus();
      }, 0);
    });
  }

  names(sec: Section): string[] {
    this.state.policy.version();
    return this.state.policy.keys([sec]);
  }

  field(sec: Section, name: string): Record<string, unknown> {
    return (this.state.policy.view()[sec] as Record<string, Record<string, unknown>> | undefined)?.[name] ?? {};
  }

  numeric(f: Record<string, unknown>) {
    return f['type'] === 'int' || f['type'] === 'decimal';
  }

  valuesText(f: Record<string, unknown>) {
    return Array.isArray(f['values']) ? (f['values'] as string[]).join(', ') : '';
  }

  bad(path: string) {
    return (this.state.diagByPath().get(path) ?? []).some((d) => d.severity === 'error');
  }

  rowMsgs(sec: Section, name: string): string[] {
    const m = this.state.diagByPath();
    const out: string[] = [];
    for (const [p, ds] of m) if (p === `${sec}.${name}` || p.startsWith(`${sec}.${name}.`)) out.push(...ds.map((d) => d.message));
    return out;
  }

  add(sec: Section) {
    const base = sec === 'inputs' ? 'input' : sec === 'vars' ? 'var' : 'output';
    let i = 1;
    while (this.names(sec).includes(`${base}_${i}`)) i++;
    const value: Record<string, unknown> = { type: 'decimal' };
    if (sec === 'outputs') value['default'] = 0;
    this.state.policy.setKey([sec], `${base}_${i}`, value);
  }

  remove(sec: Section, name: string) {
    this.state.policy.deleteKey([sec], name);
  }

  rename(sec: Section, name: string, ev: Event) {
    const el = ev.target as HTMLInputElement;
    const nn = el.value.trim();
    if (nn === name) return;
    if (!NAME_RE.test(nn) || this.names(sec).includes(nn)) {
      el.value = name;
      this.state.notifyError(`Nome inválido ou já usado: "${nn}"`);
      return;
    }
    const ns = this.sections.find((s) => s.key === sec)!.ns;
    this.state.renameVariable(ns, name, nn);
  }

  setType(sec: Section, name: string, type: string) {
    const p = this.state.policy;
    p.setText([sec, name, 'type'], type, true);
    // campos que não se aplicam ao novo tipo saem do documento
    if (type !== 'enum') p.delete([sec, name, 'values']);
    if (type !== 'int' && type !== 'decimal') {
      p.delete([sec, name, 'min']);
      p.delete([sec, name, 'max']);
    }
    if (type !== 'decimal') {
      p.delete([sec, name, 'scale']);
      p.delete([sec, name, 'rounding']);
    }
    if (type === 'enum' && !p.has([sec, name, 'values'])) p.setValue([sec, name, 'values'], ['a', 'b']);
  }

  setRequired(name: string, on: boolean) {
    if (on) this.state.policy.delete(['inputs', name, 'required']);
    else this.state.policy.setBool(['inputs', name, 'required'], false);
  }

  setAttr(sec: Section, name: string, attr: string, text: string, str = false) {
    if (text.trim() === '') this.state.policy.delete([sec, name, attr]);
    else this.state.policy.setText([sec, name, attr], text.trim(), str);
  }

  setDefault(sec: Section, name: string, text: string) {
    const t = this.field(sec, name)['type'];
    if (text === '') this.state.policy.delete([sec, name, 'default']);
    else this.state.policy.setText([sec, name, 'default'], text, t === 'string' || t === 'enum');
  }

  setValues(sec: Section, name: string, text: string) {
    const vals = text.split(',').map((s) => s.trim()).filter(Boolean);
    if (vals.length) this.state.policy.setValue([sec, name, 'values'], vals);
    else this.state.policy.delete([sec, name, 'values']);
  }
}
