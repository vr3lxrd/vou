import { Component, computed, signal } from '@angular/core';
import { CelCode } from './cel-code';
import {
  STATUS_LABEL,
  SyntaxDict,
  SyntaxEntry,
  SyntaxExample,
  SyntaxStatus,
  filterEntries,
  inlineCode,
} from './syntax-filter';

/**
 * Seção "Syntax helper": dicionário pesquisável da sintaxe CEL (cel-go do
 * go.mod) com o que o vou aceita. Só leitura: não toca na política nem nos
 * testes. O status de cada exemplo vem do dicionário, conferido pelo teste Go
 * `internal/expr/syntax_dict_test.go`.
 */
@Component({
  selector: 'vou-syntax-view',
  imports: [CelCode],
  template: `
    @if (dict(); as d) {
      <header class="head">
        <h2>Syntax helper</h2>
        <span class="ver" data-testid="syntax-version">cel-go {{ d.versao_celgo }}</span>
        <span class="hint">Sintaxe CEL e o que o vou aceita. Os exemplos usam:
          @for (s of scope(); track s.name) { <code>{{ s.name }}</code> <small>({{ s.type }})</small>{{ $last ? '.' : ', ' }} }
        </span>
      </header>

      <div class="filters row">
        <input type="text" placeholder="Buscar (ex.: min, arredondamento, %)" [value]="query()"
               (input)="query.set($any($event.target).value)" data-testid="syntax-search" aria-label="Buscar" />
        <select [value]="categoria()" (change)="categoria.set($any($event.target).value)" data-testid="syntax-category" aria-label="Categoria">
          <option value="">Todas as categorias</option>
          @for (c of d.categorias; track c.id) { <option [value]="c.id">{{ c.titulo }}</option> }
        </select>
        <select [value]="status()" (change)="status.set($any($event.target).value)" data-testid="syntax-status" aria-label="Status">
          <option value="">Todos os status</option>
          <option value="aceito">{{ statusLabel.aceito }}</option>
          <option value="rejeitado">{{ statusLabel.rejeitado }}</option>
        </select>
        <span class="hint" data-testid="syntax-count">{{ visible().length }} de {{ d.entradas.length }} entradas</span>
      </div>

      @if (visible().length === 0) {
        <p class="empty" data-testid="syntax-empty">nenhuma entrada encontrada</p>
      }

      <div class="list">
        @for (e of visible(); track e.id) {
          <article class="entry" [attr.data-testid]="'syntax-entry-' + e.id" [attr.data-status]="e.status">
            <div class="row title">
              <h3>{{ e.titulo }}</h3>
              <span class="cat">{{ catTitle()[e.categoria] }}</span>
              <span class="status" [class.rej]="e.status === 'rejeitado'" data-testid="syntax-entry-status">{{ statusLabel[e.status] }}</span>
            </div>
            <code class="syntax">{{ e.sintaxe }}</code>
            <p class="desc">@for (s of seg(e.descricao); track $index) { @if (s.code) { <code>{{ s.text }}</code> } @else { {{ s.text }} } }</p>
            @if (e.observacao) {
              <p class="obs" data-testid="syntax-entry-obs"><strong>No vou:</strong>
                @for (s of seg(e.observacao); track $index) { @if (s.code) { <code>{{ s.text }}</code> } @else { {{ s.text }} } }</p>
            }
            <ul class="examples">
              @for (x of e.exemplos; track $index) {
                <li class="ex" [class.rej]="x.esperado === 'rejeita'" data-testid="syntax-example">
                  <span class="badge" [class.rej]="x.esperado === 'rejeita'">{{ x.esperado }}</span>
                  <vou-cel-code class="code" [code]="x.cel" data-testid="syntax-example-code" />
                  <button class="btn small" (click)="copy(x.cel, e.id + ':' + $index)" data-testid="syntax-copy"
                          [attr.aria-label]="'Copiar ' + x.cel">{{ copied() === e.id + ':' + $index ? 'copiado' : 'copiar' }}</button>
                  @if (detail(x); as dt) { <span class="detail mono" data-testid="syntax-example-detail">{{ dt }}</span> }
                </li>
              }
            </ul>
          </article>
        }
      </div>
    } @else if (loadError()) {
      <p class="err">Não foi possível carregar o dicionário: {{ loadError() }}</p>
    } @else {
      <p class="hint">carregando dicionário…</p>
    }
  `,
  styles: `
    :host { display: block; }
    .head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-bottom: 10px; }
    .head h2 { margin: 0; font-size: 18px; }
    .ver { font-size: 12px; background: #eef2f7; border-radius: 10px; padding: 1px 8px; }
    .head .hint { flex-basis: 100%; }
    .filters { position: sticky; top: -14px; z-index: 1; background: var(--vou-bg); padding: 6px 0; margin-bottom: 6px; }
    .filters input { width: 280px; }
    .empty { color: var(--vou-muted); font-style: italic; }
    .list { display: flex; flex-direction: column; gap: 10px; }
    .entry { background: #fff; border: 1px solid var(--vou-border); border-radius: 6px; padding: 10px 12px; }
    .entry[data-status='rejeitado'] { border-left: 3px solid var(--vou-error); }
    .entry[data-status='aceito'] { border-left: 3px solid var(--vou-hit); }
    .title h3 { margin: 0; font-size: 15px; }
    .cat { font-size: 11px; color: var(--vou-muted); border: 1px solid var(--vou-border); border-radius: 9px; padding: 0 6px; }
    .status { font-size: 11px; border-radius: 9px; padding: 1px 7px; background: var(--vou-hit-bg); color: var(--vou-hit); font-weight: 600; }
    .status.rej { background: var(--vou-error-bg); color: var(--vou-error); }
    .syntax { display: inline-block; margin: 6px 0 2px; background: #f3f4f6; border-radius: 4px; padding: 1px 6px; font-size: 12.5px; }
    .desc, .obs { margin: 6px 0; line-height: 1.45; }
    .obs { background: var(--vou-warn-bg); border-radius: 4px; padding: 5px 8px; }
    .desc code, .obs code { background: #f3f4f6; border-radius: 3px; padding: 0 3px; }
    .examples { list-style: none; padding: 0; margin: 6px 0 0; display: flex; flex-direction: column; gap: 4px; }
    .ex { display: grid; grid-template-columns: 62px 1fr auto; align-items: center; gap: 2px 8px; background: #fafbfc; border: 1px solid #eceff3; border-radius: 4px; padding: 3px 6px; }
    .badge { font-size: 11px; text-align: center; border-radius: 9px; padding: 0 6px; background: var(--vou-hit-bg); color: var(--vou-hit); }
    .badge.rej { background: var(--vou-error-bg); color: var(--vou-error); }
    .detail { grid-column: 2 / 4; font-size: 12px; color: var(--vou-muted); }
    .ex.rej .detail { color: var(--vou-error); }
  `,
})
export class SyntaxView {
  readonly statusLabel = STATUS_LABEL;
  readonly dict = signal<SyntaxDict | null>(null);
  readonly loadError = signal('');

  readonly query = signal('');
  readonly categoria = signal('');
  readonly status = signal<'' | SyntaxStatus>('');
  readonly copied = signal('');
  private copiedTimer?: ReturnType<typeof setTimeout>;

  readonly visible = computed<SyntaxEntry[]>(() => {
    const d = this.dict();
    if (!d) return [];
    return filterEntries(d.entradas, { query: this.query(), categoria: this.categoria(), status: this.status() });
  });
  readonly catTitle = computed(() =>
    Object.fromEntries((this.dict()?.categorias ?? []).map((c) => [c.id, c.titulo])) as Record<string, string>,
  );
  readonly scope = computed(() =>
    Object.entries(this.dict()?.escopo ?? {}).map(([name, type]) => ({ name, type })),
  );

  readonly seg = inlineCode;

  constructor() {
    // carregado sob demanda: o dicionário vira um chunk separado do bundle
    import('./cel-syntax.json').then(
      (m) => this.dict.set(m.default as SyntaxDict),
      (e: unknown) => this.loadError.set(String(e)),
    );
  }

  detail(x: SyntaxExample): string {
    if (x.esperado === 'rejeita') return x.erro ? `erro: ${x.erro}` : '';
    if (x.resultado === undefined) return '';
    const ctx = [
      x.escala !== undefined ? `scale: ${x.escala}` : '',
      x.arredondamento ? `rounding: ${x.arredondamento}` : '',
    ].filter(Boolean);
    return `→ ${x.resultado}${ctx.length ? `  (${ctx.join(', ')})` : ''}`;
  }

  async copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    this.copied.set(key);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(''), 1500);
  }
}
