import { Component, computed, inject, input } from '@angular/core';
import { AppState } from '../core/app-state';
import { Icon } from '../shared/ui/icon';
import { Button } from '../shared/ui/button';

/** Casos de teste que passam por um nó, com o resultado de cada um. */
@Component({
  selector: 'vou-node-cases',
  imports: [Icon, Button],
  template: `
    <section class="cases" data-testid="node-cases" aria-labelledby="node-cases-title">
      <header class="head">
        <h3 id="node-cases-title">Casos de teste neste nó</h3>
        @if (cases().length) {
          <span class="count" [class.bad]="failed() > 0" data-testid="node-cases-count">{{ passed() }} de {{ cases().length }} passam</span>
        }
      </header>
      @if (!state.tests.loaded()) {
        <p class="muted">Nenhum arquivo de testes aberto.
          <button class="link" (click)="state.openTests()" data-testid="node-cases-open">Abrir testes…</button> ou
          <button class="link" (click)="state.newTests()">criar um</button>.</p>
      } @else if (state.testsStatus().kind === 'blocked') {
        <p class="muted">Os testes não rodam enquanto a política tiver erros.</p>
      } @else if (!state.testsResult()) {
        <p class="muted">Rodando os testes…</p>
      } @else if (!cases().length) {
        <p class="muted">Nenhum caso de teste passa por este nó.</p>
        @if (state.simResult()?.executed) {
          <button vou-button size="small" icon="add" (click)="state.saveSimAsCase()" data-testid="node-cases-save-sim">Salvar simulação como caso</button>
        }
      } @else {
        <ul class="list">
          @for (c of cases(); track c.name) {
            <li>
              <button class="case" [class.fail]="!c.passed" (click)="state.openCase(c.name)" [attr.data-testid]="'node-case-' + c.name" [attr.data-passed]="c.passed">
                <vou-icon class="st" [name]="c.passed ? 'check_circle' : 'cancel'" />
                <span class="sr-only">{{ c.passed ? 'passou' : 'falhou' }}</span>
                <span class="nm">{{ c.name }}</span>
                @if (isTable() && c.row !== undefined) { <span class="row-n">linha {{ c.row + 1 }}</span> }
                @if (!c.passed) {
                  <span class="diff mono">
                    @for (d of c.diffs; track d.key) { <span>{{ c.diffs.length > 1 ? d.key + ': ' : '' }}esperado {{ d.expected }} · obtido {{ d.got }}</span> }
                  </span>
                }
              </button>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host { display: block; margin-top: 18px; }
    .head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 6px; }
    h3 { margin: 0; font-size: 13px; font-weight: 600; color: var(--vou-text-strong); }
    .count { font-size: 12px; color: var(--vou-success); } .count.bad { color: var(--vou-danger); }
    p { margin: 4px 0 8px; font-size: 13px; }
    .list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--vou-line); border-radius: var(--vou-radius-lg); background: var(--vou-surface); overflow: hidden; }
    li + li { border-top: 1px solid var(--vou-line-faint); }
    .case { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 6px 12px; border: 0; background: transparent; font: inherit; text-align: left; cursor: pointer; color: var(--vou-text-strong); }
    .case:hover { background: var(--vou-hover); }
    .st { color: var(--vou-success); --vou-icon-size: 16px; } .fail .st { color: var(--vou-danger); }
    .nm { flex: none; }
    .row-n { font-size: 12px; color: var(--vou-text); }
    .diff { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; font-size: 12px; color: var(--vou-danger); }
  `,
})
export class NodeCases {
  readonly state = inject(AppState);
  readonly nodeId = input.required<string>();
  readonly isTable = input(false);
  readonly cases = computed(() => this.state.casesByNode().get(this.nodeId()) ?? []);
  readonly passed = computed(() => this.cases().filter((c) => c.passed).length);
  readonly failed = computed(() => this.cases().length - this.passed());
}
