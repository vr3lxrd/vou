import { Icon } from '../shared/ui/icon';
import { ScrollingModule, CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { Component, ElementRef, HostListener, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { AppState } from '../core/app-state';
import { Path, scalarFromText, viewText } from '../core/doc-store';
import { formatPath } from '../core/path';
import { ExpressionInput } from '../shared/cel/expression-input';
import { MatMenuModule } from '@angular/material/menu';
import { Segmented, SegmentOption } from '../shared/ui/segmented';
import { Button } from '../shared/ui/button';
import { defaultFor } from './assign-list';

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
  imports: [ScrollingModule, MatMenuModule, ExpressionInput, Icon, Segmented, Button],
  template: `
    <div class="bar">
      <span class="lbl" id="hp-label">Acerto</span>
      <vou-segmented [options]="hitOptions" [value]="node()['hit_policy'] ?? 'first'" label="Acerto (hit_policy)" testId="hit-policy" data-testid="hit-policy"
        (valueChange)="state.policy.setText(base().concat(['hit_policy']), $event, true)" />
      <span class="grow"></span>
      <button vou-button size="small" variant="ghost" icon="add" (click)="addCondCol()" data-testid="add-cond-col">Condição</button>
      <button vou-button size="small" variant="ghost" icon="add" (click)="addResCol()" data-testid="add-res-col">Resultado</button>
      <button vou-button size="small" variant="ghost" icon="add" (click)="addRow(rules().length)" data-testid="add-row">Linha</button>
      <button class="icon-btn" [matMenuTriggerFor]="keysMenu" title="Atalhos de teclado" aria-label="Atalhos de teclado da tabela" data-testid="grid-shortcuts"><vou-icon name="keyboard" /></button>
      <mat-menu #keysMenu="matMenu" xPosition="before" class="vou-keys">
        <div class="keys" (click)="$event.stopPropagation()" data-testid="grid-shortcuts-panel">
          <div class="kh">Atalhos da tabela</div>
          <dl>
            <dt><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd></dt><dd>mover entre células</dd>
            <dt><kbd>Tab</kbd></dt><dd>próxima célula</dd>
            <dt><kbd>Enter</kbd> ou <kbd>F2</kbd></dt><dd>editar a célula</dd>
            <dt>digitar</dt><dd>substitui o valor</dd>
            <dt><kbd>Esc</kbd></dt><dd>sair da edição</dd>
            <dt><kbd>Delete</kbd></dt><dd>limpar a célula</dd>
            <dt><kbd>Alt</kbd> <kbd>↑</kbd><kbd>↓</kbd></dt><dd>mover a linha</dd>
            <dt>botão direito</dt><dd>menu da linha</dd>
          </dl>
        </div>
      </mat-menu>
    </div>

    <div class="grid" [style.--tpl]="template()">
      <div class="groups" aria-hidden="true">
        <div class="g if" [style.grid-column]="'2 / span ' + nCond()">SE <span>condições</span></div>
        <div class="g then" [style.grid-column]="(2 + nCond()) + ' / span ' + nRes()">ENTÃO <span>resultados</span></div>
      </div>
      <div class="hdr">
        <div class="rn">#</div>
        @for (h of headers(); track $index; let c = $index) {
          <div class="h" [class.cond]="c < nCond()" [class.res]="c >= nCond()" [attr.data-testid]="'hdr-' + c">
            @if (c < nCond()) {
              <vou-expr [value]="h" (valueChange)="state.policy.setText(base().concat(['inputs', c]), $event)"
                [diagnostics]="diags(base(), 'inputs', c)" [testId]="'hdr-expr-' + c" placeholder="input.campo" />
            } @else {
              <vou-expr [value]="h" mode="target" (valueChange)="state.policy.setText(base().concat(['outputs', c - nCond()]), $event, true)"
                [diagnostics]="diags(base(), 'outputs', c - nCond())" [testId]="'hdr-target-' + c" placeholder="output.campo" />
            }
            <button class="icon-btn colmenu" [matMenuTriggerFor]="colMenu" [matMenuTriggerData]="{ c: c }" title="Ações da coluna"
              [attr.aria-label]="'Ações da coluna ' + h" [attr.data-testid]="'col-menu-' + c"><vou-icon name="more_vert" /></button>
          </div>
        }
        <div class="act"></div>
      </div>
      <mat-menu #colMenu="matMenu" xPosition="before">
        <ng-template matMenuContent let-c="c">
          <button mat-menu-item (click)="moveCol(c, -1)" [disabled]="!canMoveCol(c, -1)" [attr.data-testid]="'col-left-' + c"><vou-icon name="arrow_back" /><span class="mi">Mover para a esquerda</span></button>
          <button mat-menu-item (click)="moveCol(c, 1)" [disabled]="!canMoveCol(c, 1)" [attr.data-testid]="'col-right-' + c"><vou-icon name="arrow_forward" /><span class="mi">Mover para a direita</span></button>
          <button mat-menu-item (click)="removeCol(c)" [attr.data-testid]="'col-remove-' + c"><vou-icon name="delete" /><span class="mi">Remover coluna</span></button>
        </ng-template>
      </mat-menu>

      <div class="vpwrap">
        <cdk-virtual-scroll-viewport #vp [itemSize]="rowH" class="vp" [style.height.px]="vpHeight()" tabindex="0" aria-label="Linhas da tabela"
          (keydown)="onKey($event)" data-testid="grid" [minBufferPx]="rowH * 8" [maxBufferPx]="rowH * 20">
          <div *cdkVirtualFor="let row of rules(); let r = index; trackBy: trackIdx" class="r"
            [class.hit]="hitRow() === r" [class.rwarn]="rowSev(r) === 'warning'" [class.rerr]="rowSev(r) === 'error'"
            [attr.data-testid]="'row-' + r" [attr.data-hit]="hitRow() === r ? 'true' : null"
            (contextmenu)="openMenu($event, r)">
            <div class="rn" [title]="rowTitle(r)">{{ r + 1 }}</div>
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
            <div class="act">
              @if (hitRow() === r) { <span class="casou" data-testid="row-hit-badge">casou</span> }
              <button class="icon-btn" (click)="openMenu($event, r)" title="Menu da linha" [attr.aria-label]="'Menu da linha ' + (r + 1)" [attr.data-testid]="'row-menu-' + r"><vou-icon name="more_horiz" /></button>
            </div>
          </div>
        </cdk-virtual-scroll-viewport>
        <div class="band" [class.on]="hitRow() >= 0" aria-hidden="true"
          [style.top.px]="(hitRow() >= 0 ? hitRow() : lastHit) * rowH" [style.transform]="'translateY(' + -scrollTop() + 'px)'"></div>
      </div>
    </div>
    @if (hitRow() === -2) { <div class="nomatch" data-testid="no-match"><vou-icon name="block" /> Nenhuma linha casou nesta simulação.</div> }

    @if (menu(); as m) {
      <div class="ctx" role="menu" [style.left.px]="m.x" [style.top.px]="m.y" data-testid="row-context-menu" (click)="$event.stopPropagation()">
        <button role="menuitem" (click)="addRow(m.r)" data-testid="ctx-insert-above"><vou-icon name="vertical_align_top" /> Inserir acima</button>
        <button role="menuitem" (click)="addRow(m.r + 1)" data-testid="ctx-insert-below"><vou-icon name="vertical_align_bottom" /> Inserir abaixo</button>
        <button role="menuitem" (click)="dupRow(m.r)" data-testid="ctx-duplicate"><vou-icon name="content_copy" /> Duplicar</button>
        <button role="menuitem" (click)="moveRow(m.r, -1)" data-testid="ctx-up"><vou-icon name="arrow_upward" /> Mover para cima</button>
        <button role="menuitem" (click)="moveRow(m.r, 1)" data-testid="ctx-down"><vou-icon name="arrow_downward" /> Mover para baixo</button>
        <button role="menuitem" class="danger" (click)="removeRow(m.r)" data-testid="ctx-remove"><vou-icon name="delete" /> Remover</button>
      </div>
    }
  `,
  styles: `
    :host { display: block; position: relative; }
    .bar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
    .lbl { font-size: 12px; color: var(--vou-text); }
    .grow { flex: 1; }
    .grid { border: 1px solid var(--vou-line); border-radius: var(--vou-radius); background: var(--vou-surface); overflow-x: auto; }
    .groups, .hdr, .r { display: grid; grid-template-columns: var(--tpl); min-width: min-content; }
    .g { font-size: 12px; font-weight: 600; letter-spacing: .06em; padding: 5px 10px; grid-row: 1; }
    .g span { font-weight: 400; letter-spacing: 0; margin-left: 4px; }
    .g.if { background: var(--vou-if); color: var(--vou-if-text); }
    .g.then { background: var(--vou-then); color: var(--vou-then-text); box-shadow: inset 1px 0 0 var(--vou-line); }
    .hdr { background: var(--vou-head); border-bottom: 1px solid var(--vou-line); position: sticky; top: 0; z-index: 1; }
    .h { display: flex; align-items: center; gap: 2px; padding: 6px 4px 6px 6px; border-right: 1px solid var(--vou-line-faint); min-width: 0; }
    .h vou-expr { flex: 1; min-width: 0; }
    .h.res { box-shadow: inset 0 2px 0 var(--vou-then); }
    .h.cond { box-shadow: inset 0 2px 0 var(--vou-if); }
    .colmenu { opacity: 0; transition: opacity .12s ease; }
    .h:hover .colmenu, .h:focus-within .colmenu, .colmenu[aria-expanded='true'], .colmenu:focus-visible { opacity: 1; }
    .rn { display: flex; align-items: center; justify-content: center; font-size: 12px; color: var(--vou-text-faint); background: var(--vou-head); border-right: 1px solid var(--vou-line-faint); font-variant-numeric: tabular-nums; }
    .vpwrap { position: relative; overflow: hidden; min-width: min-content; }
    .vp { display: block; outline: none; width: 100%; }
    .vp:focus-visible { box-shadow: inset 0 0 0 2px var(--vou-accent-soft); }
    .r { height: ${ROW_H}px; box-shadow: inset 0 -1px 0 var(--vou-line-faint); }
    .r.rwarn .rn { background: var(--vou-warning-soft); color: var(--vou-warning); font-weight: 700; }
    .r.rerr .rn { background: var(--vou-danger-soft); color: var(--vou-danger); font-weight: 700; }
    .r.hit .rn { color: var(--vou-success); font-weight: 700; }
    .cell { display: flex; align-items: center; padding: 0 10px; border-right: 1px solid var(--vou-line-faint); min-width: 0; cursor: cell; font-family: var(--vou-mono); font-size: 13px; color: var(--vou-text-strong); }
    .cell.cond { background: color-mix(in srgb, var(--vou-if) 35%, transparent); }
    .cell.res { background: color-mix(in srgb, var(--vou-then) 35%, transparent); }
    .cell .txt { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cell.sel { outline: 2px solid var(--vou-accent); outline-offset: -2px; background: var(--vou-surface); position: relative; z-index: 1; }
    .cell.cerr { background: var(--vou-danger-soft); box-shadow: inset 0 -2px 0 var(--vou-danger); }
    .cell.cwarn { background: var(--vou-warning-soft); box-shadow: inset 0 -2px 0 var(--vou-warning); }
    .cell vou-expr { width: 100%; }
    .act { display: flex; align-items: center; justify-content: flex-end; gap: 2px; padding-right: 4px; }
    .casou { font-size: 12px; font-weight: 500; color: var(--vou-success); background: var(--vou-success-soft); border-radius: 999px; padding: 1px 7px; }
    .band { position: absolute; left: 0; right: 0; top: 0; height: ${ROW_H}px; pointer-events: none; opacity: 0;
      background: color-mix(in srgb, var(--vou-success) 10%, transparent); box-shadow: inset 3px 0 0 var(--vou-success), inset 0 0 0 1px color-mix(in srgb, var(--vou-success) 35%, transparent);
      transition: top .22s cubic-bezier(.2, 0, 0, 1), opacity .18s ease; }
    .band.on { opacity: 1; }
    @media (prefers-reduced-motion: reduce) { .band { transition: none; } }
    .nomatch { display: flex; align-items: center; gap: 6px; margin-top: 8px; color: var(--vou-text); font-size: 12px; --vou-icon-size: 16px; }
    .ctx { position: fixed; z-index: 1000; background: var(--vou-surface); border-radius: var(--vou-radius); box-shadow: var(--vou-shadow-pop); display: flex; flex-direction: column; min-width: 190px; padding: 4px; }
    .ctx button { display: flex; align-items: center; gap: 10px; text-align: left; border: 0; background: transparent; padding: 6px 10px; cursor: pointer; font: inherit; font-size: 13px; border-radius: 5px; color: var(--vou-text-strong); --vou-icon-size: 16px; }
    .ctx button vou-icon { color: var(--vou-icon); }
    .ctx button:hover, .ctx button:focus-visible { background: var(--vou-hover); }
    .ctx button.danger:hover { color: var(--vou-danger); } .ctx button.danger:hover vou-icon { color: var(--vou-danger); }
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
  readonly template = computed(() => `44px repeat(${this.nCond() + this.nRes()}, minmax(150px, 1fr)) 84px`);
  readonly hitOptions: SegmentOption[] = [
    { value: 'first', label: 'primeira', hint: 'hit_policy: first — vale a primeira linha que casar' },
    { value: 'unique', label: 'única', hint: 'hit_policy: unique — no máximo uma linha pode casar' },
  ];
  /** Rolagem vertical do viewport: a faixa da linha casada acompanha sem transição. */
  readonly scrollTop = signal(0);
  /** Última linha casada: a faixa sai dali (esmaecendo) quando o destaque some. */
  lastHit = 0;
  readonly vpHeight = computed(() => Math.min(Math.max(this.rules().length, 1) * ROW_H, MAX_VP_H));

  readonly sel = signal<Sel | null>(null);
  readonly editing = signal(false);
  readonly menu = signal<{ x: number; y: number; r: number } | null>(null);

  /** Linha casada na simulação (-1 = sem trace; -2 = nenhuma linha casou). */
  readonly hitRow = computed(() => {
    const e = this.state.highlight()?.find((t) => t.id === this.node()['id'] && t.type === 'decision_table');
    if (!e) return -1;
    const r = e.outcome === 'no_match' ? -2 : (e.row ?? -1);
    if (r >= 0) this.lastHit = r;
    return r;
  });

  constructor() {
    effect((onCleanup) => {
      const vp = this.vp();
      if (!vp) return;
      const sub = vp.elementScrolled().subscribe(() => this.scrollTop.set(vp.measureScrollOffset('top')));
      onCleanup(() => sub.unsubscribe());
    });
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
    const msgs = this.diags(this.base(), 'rules', r).map((d) => d.message).join('\n');
    return (msgs ? msgs + '\n' : '') + `linha ${r + 1} · rules[${r}]`;
  }

  // --- seleção e teclado -------------------------------------------------------
  isSel(r: number, c: number) {
    const s = this.sel();
    return !!s && s.r === r && s.c === c;
  }
  select(r: number, c: number) {
    // clicar dentro da célula em edição (no próprio editor) não encerra a edição
    if (this.editing() && this.isSel(r, c)) return;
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
  canMoveCol(c: number, d: number) {
    const cond = c < this.nCond();
    const to = c + d;
    return cond ? to >= 0 && to < this.nCond() : to >= this.nCond() && to < this.cols();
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
