import { Component, effect, inject } from '@angular/core';
import { AppState } from '../core/app-state';
import { viewText } from '../core/doc-store';
import { FIELD_TYPES, Ns, ROUNDING_MODES } from '../core/models';

type Section = 'inputs' | 'vars' | 'outputs';
const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

@Component({
  selector: 'vou-contracts-view',
  template: `
    @for (sec of sections; track sec.key) {
      <section class="card" [attr.data-testid]="'contract-' + sec.key">
        <div class="row head">
          <h3>{{ sec.title }}</h3>
          <button class="btn small" (click)="add(sec.key)" [attr.data-testid]="'add-' + sec.key">+ {{ sec.single }}</button>
        </div>
        @if (names(sec.key).length === 0) { <p class="muted">Nenhum item.</p> }
        @else {
          <table>
            <thead>
              <tr>
                <th>nome</th><th>tipo</th>
                @if (sec.key === 'inputs') { <th>obrig.</th><th>min</th><th>max</th> }
                <th>values (enum)</th><th>default</th>
                @if (sec.key === 'outputs') { <th>scale</th><th>rounding</th> }
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (name of names(sec.key); track name) {
                @let f = field(sec.key, name);
                <tr [id]="'contract-' + sec.key + '-' + name" [class.rowbad]="bad(sec.key + '.' + name)">
                  <td>
                    <input type="text" [value]="name" (change)="rename(sec.key, name, $event)" [attr.data-testid]="'name-' + sec.key + '-' + name" />
                  </td>
                  <td>
                    <select (change)="setType(sec.key, name, $any($event.target).value)" [attr.data-testid]="'type-' + sec.key + '-' + name">
                      @for (t of types; track t) { <option [value]="t" [selected]="f['type'] === t">{{ t }}</option> }
                    </select>
                  </td>
                  @if (sec.key === 'inputs') {
                    <td><input type="checkbox" [checked]="f['required'] !== false" (change)="setRequired(name, $any($event.target).checked)" [attr.data-testid]="'required-' + name" /></td>
                    <td><input type="text" class="num" [disabled]="!numeric(f)" [value]="f['min'] ?? ''" (input)="setAttr(sec.key, name, 'min', $any($event.target).value)" [class.invalid]="bad(sec.key + '.' + name + '.min')" [attr.data-testid]="'min-' + name" /></td>
                    <td><input type="text" class="num" [disabled]="!numeric(f)" [value]="f['max'] ?? ''" (input)="setAttr(sec.key, name, 'max', $any($event.target).value)" [attr.data-testid]="'max-' + name" /></td>
                  }
                  <td><input type="text" [disabled]="f['type'] !== 'enum'" [value]="valuesText(f)" (change)="setValues(sec.key, name, $any($event.target).value)" placeholder="a, b, c" [class.invalid]="bad(sec.key + '.' + name + '.values')" [attr.data-testid]="'values-' + sec.key + '-' + name" /></td>
                  <td><input type="text" class="num" [value]="text(f['default'])" (input)="setDefault(sec.key, name, $any($event.target).value)" [class.invalid]="bad(sec.key + '.' + name + '.default')" [attr.data-testid]="'default-' + sec.key + '-' + name" /></td>
                  @if (sec.key === 'outputs') {
                    <td><input type="text" class="num" [disabled]="f['type'] !== 'decimal'" [value]="f['scale'] ?? ''" (input)="setAttr(sec.key, name, 'scale', $any($event.target).value)" [class.invalid]="bad(sec.key + '.' + name + '.scale')" [attr.data-testid]="'scale-' + name" /></td>
                    <td>
                      <select [disabled]="f['type'] !== 'decimal'" (change)="setAttr(sec.key, name, 'rounding', $any($event.target).value, true)" [attr.data-testid]="'rounding-' + name">
                        <option value="" [selected]="!f['rounding']">(política)</option>
                        @for (m of modes; track m) { <option [value]="m" [selected]="f['rounding'] === m">{{ m }}</option> }
                      </select>
                    </td>
                  }
                  <td><button class="btn small" (click)="remove(sec.key, name)" title="Remover" [attr.data-testid]="'remove-' + sec.key + '-' + name">✕</button></td>
                </tr>
                @if (rowMsgs(sec.key, name); as msgs) {
                  @if (msgs.length) { <tr class="msgrow"><td [attr.colspan]="11"><span class="err">{{ msgs.join(' · ') }}</span></td></tr> }
                }
              }
            </tbody>
          </table>
        }
      </section>
    }
  `,
  styles: `
    .card { background: var(--vou-panel); border: 1px solid var(--vou-border); border-radius: 6px; padding: 10px 14px; margin-bottom: 12px; overflow-x: auto; }
    h3 { margin: 0; }
    .head { justify-content: space-between; margin-bottom: 6px; }
    table { border-collapse: collapse; width: 100%; }
    th { text-align: left; font-size: 11px; color: var(--vou-muted); font-weight: 500; padding: 2px 4px; }
    td { padding: 2px 4px; vertical-align: top; }
    td input[type=text] { width: 100%; min-width: 70px; }
    td input.num { min-width: 56px; }
    .rowbad td { background: var(--vou-error-bg); }
    .msgrow td { padding: 0 6px 4px; font-size: 12px; }
  `,
})
export class ContractsView {
  private readonly state = inject(AppState);
  readonly types = FIELD_TYPES;
  readonly modes = ROUNDING_MODES;
  readonly text = viewText;
  readonly sections: { key: Section; ns: Ns; title: string; single: string }[] = [
    { key: 'inputs', ns: 'input', title: 'Inputs', single: 'input' },
    { key: 'vars', ns: 'var', title: 'Vars (intermediárias)', single: 'var' },
    { key: 'outputs', ns: 'output', title: 'Outputs', single: 'output' },
  ];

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
