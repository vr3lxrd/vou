import { ScrollingModule, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { Component, ElementRef, HostListener, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { AppState } from '../core/app-state';
import { Path, scalarFromText, viewText } from '../core/doc-store';
import { formatPath } from '../core/path';
import { ExpressionInput } from '../shared/cel/expression-input';
import { defaultFor } from './assign-list';
import { TraceBadge } from './node-editors';

const ROW_H = 32;
const MAX_VP_H = 420;

interface Sel {
  r: number;
  c: number;
}

/**
 * Grade de decision table (UX inspirada no jdm-editor): colunas de condição e
 * de resultado distintas, cabeçalho editável, número da linha, menu de
 * contexto, teclado, virtual scroll e CodeMirror só na célula em edição.
 */
@Component({
  selector: 'vou-decision-table',
  imports: [ScrollingModule, ExpressionInput, TraceBadge],
  template: `
    <div class="bar row">
      <strong>Tabela de decisão</strong>
      <label class="row">hit_policy
        <select [value]="node()['hit_policy'] ?? 'first'" (change)="state.policy.setText(base().concat(['hit_policy']), $any($event.target).value, true)" data-testid="hit-policy">
          <option value="first" [selected]="node()['hit_policy'] === 'first'">first</option>
          <option value="unique" [selected]="node()['hit_policy'] === 'unique'">unique</option>
        </select>
      </label>
      <button class="btn small" (click)="addCondCol()" data-testid="add-cond-col">+ condição</button>
      <button class="btn small" (click)="addResCol()" data-testid="add-res-col">+ resultado</button>
      <button class="btn small" (click)="addRow(rules().length)" data-testid="add-row">+ linha</button>
      <vou-trace-badge [nodeId]="node()['id']" />
      <span class="hint">{{ rules().length }} linhas · setas/Tab/Enter navegam · Alt+↑/↓ move a linha · botão direito: menu</span>
    </div>

    <div class="grid" [style.--tpl]="template()">
      <div class="hdr">
        <div class="rn">#</div>
        @for (h of headers(); track $index; let c = $index) {
          <div class="h" [class.cond]="c < nCond()" [class.res]="c >= nCond()" [attr.data-testid]="'hdr-' + c">
            <div class="tag row">
              <span>{{ c < nCond() ? 'SE' : 'ENTÃO' }}</span>
              <span class="grow"></span>
              <button class="mini" (click)="moveCol(c, -1)" title="Mover para a esquerda" [attr.data-testid]="'col-left-' + c">◀</button>
              <button class="mini" (click)="moveCol(c, 1)" title="Mover para a direita" [attr.data-testid]="'col-right-' + c">▶</button>
              <button class="mini" (click)="removeCol(c)" title="Remover coluna" [attr.data-testid]="'col-remove-' + c">✕</button>
            </div>
            @if (c < nCond()) {
              <vou-expr [value]="h" (valueChange)="state.policy.setText(base().concat(['inputs', c]), $event)"
                [diagnostics]="diags(base(), 'inputs', c)" [testId]="'hdr-expr-' + c" placeholder="input.campo" />
            } @else {
              <select (change)="state.policy.setText(base().concat(['outputs', c - nCond()]), $any($event.target).value, true)" [attr.data-testid]="'hdr-target-' + c">
                @for (o of targetOptions(h); track o) { <option [value]="o" [selected]="o === h">{{ o }}</option> }
              </select>
            }
          </div>
        }
        <div class="act"></div>
      </div>

      <cdk-virtual-scroll-viewport #vp [itemSize]="rowH" class="vp" [style.height.px]="vpHeight()" tabindex="0"
        (keydown)="onKey($event)" data-testid="grid" [minBufferPx]="rowH * 8" [maxBufferPx]="rowH * 20">
        <div *cdkVirtualFor="let row of rules(); let r = index; trackBy: trackIdx" class="r"
          [class.hit]="hitRow() === r" [class.rwarn]="rowSev(r) === 'warning'" [class.rerr]="rowSev(r) === 'error'"
          [attr.data-testid]="'row-' + r" [attr.data-hit]="hitRow() === r ? 'true' : null"
          (contextmenu)="openMenu($event, r)">
          <div class="rn" [title]="rowTitle(r)">{{ r }}</div>
          @for (cell of row; track $index; let c = $index) {
            <div class="cell" [class.cond]="c < nCond()" [class.res]="c >= nCond()" [class.sel]="isSel(r, c)"
              [class.cerr]="cellSev(r, c) === 'error'" [class.cwarn]="cellSev(r, c) === 'warning'"
              [attr.title]="cellTitle(r, c)" [attr.data-testid]="'cell-' + r + '-' + c"
              (mousedown)="select(r, c)" (dblclick)="startEdit()">
              @if (editing() && isSel(r, c)) {
                <vou-expr class="bare" [value]="text(cell)" (valueChange)="setCell(r, c, $event)" [autofocus]="true"
                  [mode]="c < nCond() ? 'cell' : 'expr'" [testId]="'cell-edit'"
                  (enter)="finishEdit(1, 0)" (tab)="finishEdit(0, $event ? -1 : 1)" (escape)="finishEdit(0, 0)" (blurred)="onBlur(r, c)" />
              } @else {
                <span class="txt">{{ cell }}</span>
              }
            </div>
          }
          <div class="act"><button class="mini" (click)="openMenu($event, r)" title="Menu da linha" [attr.data-testid]="'row-menu-' + r">⋯</button></div>
        </div>
      </cdk-virtual-scroll-viewport>
    </div>
    @if (hitRow() === -2) { <div class="nomatch" data-testid="no-match">Nenhuma linha casou nesta simulação.</div> }

    @if (menu(); as m) {
      <div class="ctx" [style.left.px]="m.x" [style.top.px]="m.y" data-testid="row-context-menu" (click)="$event.stopPropagation()">
        <button (click)="addRow(m.r)" data-testid="ctx-insert-above">Inserir acima</button>
        <button (click)="addRow(m.r + 1)" data-testid="ctx-insert-below">Inserir abaixo</button>
        <button (click)="dupRow(m.r)" data-testid="ctx-duplicate">Duplicar</button>
        <button (click)="moveRow(m.r, -1)" data-testid="ctx-up">Mover para cima</button>
        <button (click)="moveRow(m.r, 1)" data-testid="ctx-down">Mover para baixo</button>
        <button (click)="removeRow(m.r)" data-testid="ctx-remove">Remover</button>
      </div>
    }
  `,
  styles: `
    :host { display: block; position: relative; }
    .bar { margin-bottom: 8px; }
    .grow { flex: 1; }
    .grid { border: 1px solid var(--vou-border); border-radius: 4px; background: #fff; overflow-x: auto; }
    .hdr, .r { display: grid; grid-template-columns: var(--tpl); min-width: min-content; }
    .hdr { background: #fafbfc; border-bottom: 1px solid var(--vou-border); position: sticky; top: 0; z-index: 1; }
    .h { padding: 3px 4px; border-right: 1px solid var(--vou-border); min-width: 0; }
    .h.cond { background: var(--vou-cond); }
    .h.res { background: var(--vou-result); }
    .h select { width: 100%; }
    .tag { font-size: 10px; color: var(--vou-muted); letter-spacing: .06em; gap: 2px; }
    .mini { font-size: 10px; padding: 0 4px; border: 1px solid transparent; background: transparent; cursor: pointer; border-radius: 3px; color: var(--vou-muted); }
    .mini:hover { background: #e4e8ee; }
    .rn { display: flex; align-items: center; justify-content: center; font-size: 11px; color: var(--vou-muted); background: #fafbfc; border-right: 1px solid var(--vou-border); }
    .vp { display: block; outline: none; width: 100%; }
    .vp:focus-visible { box-shadow: inset 0 0 0 2px #1a5fb455; }
    .r { height: ${ROW_H}px; border-bottom: 1px solid #eef0f3; }
    .r.hit { background: var(--vou-hit-bg); box-shadow: inset 3px 0 0 var(--vou-hit); }
    .r.rwarn .rn { background: var(--vou-warn-bg); color: var(--vou-warn); font-weight: 700; }
    .r.rerr .rn { background: var(--vou-error-bg); color: var(--vou-error); font-weight: 700; }
    .cell { display: flex; align-items: center; padding: 0 6px; border-right: 1px solid #eef0f3; min-width: 0; cursor: cell; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 13px; }
    .cell.cond { background: #fbfcfe; }
    .cell.res { background: #fcfaff; }
    .r.hit .cell { background: transparent; }
    .cell .txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cell.sel { outline: 2px solid #1a5fb4; outline-offset: -2px; background: #fff; }
    .cell.cerr { background: var(--vou-error-bg); box-shadow: inset 0 -2px 0 var(--vou-error); }
    .cell.cwarn { background: var(--vou-warn-bg); box-shadow: inset 0 -2px 0 var(--vou-warn); }
    .cell vou-expr { width: 100%; }
    .act { display: flex; align-items: center; justify-content: center; }
    .nomatch { margin-top: 6px; color: var(--vou-muted); font-size: 12px; }
    .ctx { position: fixed; z-index: 1000; background: #fff; border: 1px solid var(--vou-border); border-radius: 6px; box-shadow: 0 4px 16px #0003; display: flex; flex-direction: column; min-width: 170px; padding: 4px; }
    .ctx button { text-align: left; border: 0; background: transparent; padding: 5px 10px; cursor: pointer; font: inherit; border-radius: 4px; }
    .ctx button:hover { background: #eef2f7; }
  `,
})
export class DecisionTableEditor {
  readonly state = inject(AppState);
  readonly index = input.required<number>();
  readonly node = input.required<Record<string, any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  readonly rowH = ROW_H;
  private readonly vp = viewChild<CdkVirtualScrollViewport>('vp');
  private readonly vpEl = viewChild('vp', { read: ElementRef });

  readonly base = computed<Path>(() => ['flow', this.index()]);
  private readonly rulesPath = computed<Path>(() => this.base().concat(['rules']));
  readonly text = viewText;
  readonly nCond = computed(() => ((this.node()['inputs'] as unknown[]) ?? []).length);
  readonly nRes = computed(() => ((this.node()['outputs'] as unknown[]) ?? []).length);
  readonly headers = computed<string[]>(() => [...((this.node()['inputs'] as unknown[]) ?? []), ...((this.node()['outputs'] as unknown[]) ?? [])].map(String));
  readonly rules = computed<string[][]>(() => ((this.node()['rules'] as unknown[][]) ?? []).map((r) => (r ?? []).map((c) => String(c ?? ''))));
  readonly template = computed(() => `44px repeat(${this.nCond() + this.nRes()}, minmax(150px, 1fr)) 34px`);
  readonly vpHeight = computed(() => Math.min(Math.max(this.rules().length, 1) * ROW_H, MAX_VP_H));

  readonly sel = signal<Sel | null>(null);
  readonly editing = signal(false);
  readonly menu = signal<{ x: number; y: number; r: number } | null>(null);

  /** Linha casada na simulação (-1 = sem trace; -2 = nenhuma linha casou). */
  readonly hitRow = computed(() => {
    const e = this.state.highlight()?.find((t) => t.id === this.node()['id'] && t.type === 'decision_table');
    if (!e) return -1;
    return e.outcome === 'no_match' ? -2 : (e.row ?? -1);
  });

  constructor() {
    effect(() => {
      const f = this.state.focus();
      if (!f || this.state.section() !== 'flow') return;
      const p = f.path;
      if (p[0] !== 'flow' || p[1] !== this.index() || p[2] !== 'rules' || typeof p[3] !== 'number') return;
      const r = p[3];
      const c = typeof p[4] === 'number' ? p[4] : 0;
      setTimeout(() => {
        this.sel.set({ r, c });
        this.editing.set(false);
        this.reveal(r);
        (this.vpEl()?.nativeElement as HTMLElement | undefined)?.focus();
      }, 0);
    });
  }

  @HostListener('document:click')
  closeMenu() {
    if (this.menu()) this.menu.set(null);
  }

  trackIdx = (i: number) => i;

  // --- diagnósticos --------------------------------------------------------
  diags(base: Path, ...rest: (string | number)[]) {
    return this.state.diagByPath().get(formatPath(base.concat(rest))) ?? [];
  }
  private cellDiags(r: number, c: number) {
    return this.diags(this.base(), 'rules', r, c);
  }
  cellSev(r: number, c: number): 'error' | 'warning' | '' {
    const d = this.cellDiags(r, c);
    return d.some((x) => x.severity === 'error') ? 'error' : d.length ? 'warning' : '';
  }
  cellTitle(r: number, c: number): string | null {
    const d = this.cellDiags(r, c);
    return d.length ? d.map((x) => x.message).join('\n') : null;
  }
  rowSev(r: number): 'error' | 'warning' | '' {
    const d = this.diags(this.base(), 'rules', r);
    return d.some((x) => x.severity === 'error') ? 'error' : d.length ? 'warning' : '';
  }
  rowTitle(r: number): string {
    return this.diags(this.base(), 'rules', r).map((d) => d.message).join('\n') || `linha ${r}`;
  }

  // --- seleção e teclado -------------------------------------------------------
  isSel(r: number, c: number) {
    const s = this.sel();
    return !!s && s.r === r && s.c === c;
  }
  select(r: number, c: number) {
    this.sel.set({ r, c });
    this.editing.set(false);
  }
  startEdit() {
    if (this.sel()) this.editing.set(true);
  }
  setCell(r: number, c: number, v: string) {
    this.state.policy.setText(this.rulesPath().concat([r, c]), v);
  }
  onBlur(r: number, c: number) {
    if (this.isSel(r, c)) this.editing.set(false);
  }
  finishEdit(dr: number, dc: number) {
    this.editing.set(false);
    if (dr || dc) this.move(dr, dc);
    setTimeout(() => (this.vpEl()?.nativeElement as HTMLElement | undefined)?.focus(), 0);
  }

  private cols() {
    return this.nCond() + this.nRes();
  }
  private move(dr: number, dc: number) {
    const s = this.sel() ?? { r: 0, c: 0 };
    const rows = this.rules().length;
    let c = s.c + dc;
    let r = s.r + dr;
    if (c >= this.cols()) { c = 0; r++; }
    if (c < 0) { c = this.cols() - 1; r--; }
    r = Math.max(0, Math.min(rows - 1, r));
    this.sel.set({ r, c: Math.max(0, Math.min(this.cols() - 1, c)) });
    this.reveal(r);
  }
  private reveal(r: number) {
    const vp = this.vp();
    if (!vp) return;
    const top = r * ROW_H;
    const off = vp.measureScrollOffset('top');
    const h = this.vpHeight();
    if (top < off) vp.scrollToOffset(top);
    else if (top + ROW_H > off + h) vp.scrollToOffset(top + ROW_H - h);
  }

  onKey(ev: KeyboardEvent) {
    if ((ev.target as HTMLElement).closest('.cm-editor') || this.editing()) return; // teclas do CodeMirror
    const s = this.sel();
    const stop = () => { ev.preventDefault(); ev.stopPropagation(); };
    switch (ev.key) {
      case 'ArrowDown': case 'ArrowUp':
        stop();
        if (ev.altKey && s) {
          this.moveRow(s.r, ev.key === 'ArrowDown' ? 1 : -1);
          this.sel.set({ r: Math.max(0, Math.min(this.rules().length - 1, s.r + (ev.key === 'ArrowDown' ? 1 : -1))), c: s.c });
        } else this.move(ev.key === 'ArrowDown' ? 1 : -1, 0);
        return;
      case 'ArrowLeft': stop(); this.move(0, -1); return;
      case 'ArrowRight': stop(); this.move(0, 1); return;
      case 'Tab': stop(); this.move(0, ev.shiftKey ? -1 : 1); return;
      case 'Enter': case 'F2': stop(); if (!s) this.sel.set({ r: 0, c: 0 }); this.editing.set(true); return;
      case 'Delete': case 'Backspace':
        if (s) { stop(); this.setCell(s.r, s.c, s.c < this.nCond() ? '-' : String(defaultFor(this.typeOfTarget(this.headers()[s.c])))); }
        return;
    }
    if (s && ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      stop();
      this.setCell(s.r, s.c, ev.key);
      this.editing.set(true);
    }
  }

  // --- operações ----------------------------------------------------------------
  openMenu(ev: MouseEvent, r: number) {
    ev.preventDefault();
    ev.stopPropagation();
    this.menu.set({ x: Math.min(ev.clientX, window.innerWidth - 190), y: Math.min(ev.clientY, window.innerHeight - 220), r });
  }

  private typeOfTarget(ref: string): string {
    const [ns, name] = ref.split('.');
    return this.state.contract().find((f) => f.ns === ns && f.name === name)?.type ?? 'decimal';
  }

  targetOptions(current: string): string[] {
    const c = this.state.contract().filter((f) => f.ns !== 'input').map((f) => `${f.ns}.${f.name}`);
    return c.includes(current) ? c : [current, ...c];
  }

  private newRowCells() {
    const cells: string[] = [];
    for (let i = 0; i < this.nCond(); i++) cells.push('-');
    for (const h of this.headers().slice(this.nCond())) cells.push(String(defaultFor(this.typeOfTarget(h))));
    return cells.map((c) => scalarFromText(c));
  }

  addRow(at: number) {
    this.state.policy.insert(this.rulesPath(), this.newRowCells(), at, true);
    this.sel.set({ r: at, c: 0 });
    this.reveal(at);
  }
  dupRow(r: number) {
    this.state.policy.duplicate(this.rulesPath(), r);
    this.sel.set({ r: r + 1, c: this.sel()?.c ?? 0 });
  }
  removeRow(r: number) {
    this.state.policy.remove(this.rulesPath(), r);
    this.sel.set(null);
  }
  moveRow(r: number, d: number) {
    this.state.policy.move(this.rulesPath(), r, r + d);
  }

  addCondCol() {
    const first = this.state.contract().find((f) => f.ns === 'input');
    const p = this.state.policy;
    const at = this.nCond();
    p.insert(this.base().concat(['inputs']), first ? `input.${first.name}` : 'input.campo', at, true);
    for (let r = 0; r < this.rules().length; r++) p.insert(this.rulesPath().concat([r]), scalarFromText('-'), at, true);
  }
  addResCol() {
    const used = new Set(this.headers().slice(this.nCond()));
    const t = this.state.contract().find((f) => f.ns !== 'input' && !used.has(`${f.ns}.${f.name}`)) ?? this.state.contract().find((f) => f.ns !== 'input');
    if (!t) return;
    const p = this.state.policy;
    p.insert(this.base().concat(['outputs']), `${t.ns}.${t.name}`, undefined, true);
    for (let r = 0; r < this.rules().length; r++) p.insert(this.rulesPath().concat([r]), scalarFromText(String(defaultFor(t.type))), undefined, true);
  }
  removeCol(c: number) {
    const p = this.state.policy;
    const cond = c < this.nCond();
    if (cond && this.nCond() <= 1) return this.state.notifyError('A tabela precisa de ao menos uma coluna de condição.');
    if (!cond && this.nRes() <= 1) return this.state.notifyError('A tabela precisa de ao menos uma coluna de resultado.');
    for (let r = 0; r < this.rules().length; r++) p.remove(this.rulesPath().concat([r]), c);
    p.remove(this.base().concat([cond ? 'inputs' : 'outputs']), cond ? c : c - this.nCond());
    this.sel.set(null);
  }
  moveCol(c: number, d: number) {
    const cond = c < this.nCond();
    const lo = cond ? 0 : this.nCond();
    const hi = cond ? this.nCond() - 1 : this.cols() - 1;
    const to = c + d;
    if (to < lo || to > hi) return;
    const p = this.state.policy;
    for (let r = 0; r < this.rules().length; r++) p.move(this.rulesPath().concat([r]), c, to);
    p.move(this.base().concat([cond ? 'inputs' : 'outputs']), c - lo, to - lo);
  }
}
