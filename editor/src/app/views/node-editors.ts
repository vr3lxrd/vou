import { Badge } from '../shared/ui/badge';
import { nodeEntry, stepIdle, stepText } from '../core/flow-ops';
import { Icon } from '../shared/ui/icon';
import { Component, computed, inject, input, signal } from '@angular/core';
import { AppState } from '../core/app-state';
import { formatPath } from '../core/path';
import { TraceEntry } from '../core/models';
import { ExpressionInput } from '../shared/cel/expression-input';
import { AssignList } from './assign-list';

/** Selo com o que a simulação executou neste nó (ramo, linha, aplicado). */
@Component({
  selector: 'vou-trace-badge',
  imports: [Badge],
  template: `
    @if (entry(); as e) {
      <vou-badge [tone]="idle(e) ? 'neutral' : 'success'" [icon]="idle(e) ? 'remove' : 'play_arrow'" data-testid="trace-badge" [attr.title]="'Na simulação atual'">{{ text(e) }}</vou-badge>
    }
  `,
})
export class TraceBadge {
  private readonly state = inject(AppState);
  readonly nodeId = input.required<string>();
  readonly entry = computed<TraceEntry | undefined>(() => this.state.highlight()?.find((t) => t.id === this.nodeId() && t.type !== 'default' && t.type !== 'rounding'));
  idle = stepIdle;
  text(e: TraceEntry) {
    if (e.type === 'decision_table') return e.outcome === 'no_match' ? 'nenhuma linha casou' : `linha ${(e.row ?? 0) + 1} casou`;
    if (e.type === 'rule') return e.outcome === 'then' ? 'entrou no então' : e.outcome === 'else' ? 'entrou no senão' : 'pulado';
    return stepText(e);
  }
}

@Component({
  selector: 'vou-rule-editor',
  imports: [ExpressionInput, AssignList, Icon],
  template: `
    <section class="blk when" aria-labelledby="lbl-when">
      <div class="lbl" id="lbl-when" title="when">Quando <span class="hint-k mono">when</span></div>
      <vou-expr [value]="node()['when'] ?? ''" (valueChange)="state.policy.setText(base().concat(['when']), $event)"
        [diagnostics]="diags('when')" testId="expr-when" placeholder="expressão booleana, ex.: input.score > 0.8" />
      @for (d of diags('when'); track d.message) { <div class="msg err">{{ d.message }}</div> }
    </section>
    <section class="blk then" [class.ran]="outcome() === 'then'" aria-labelledby="lbl-then">
      <div class="lbl" id="lbl-then" title="then">Então <span class="hint-k mono">then</span>
        @if (outcome() === 'then') { <span class="ran-l" data-testid="rule-ran-then">entrou aqui na simulação</span> }
      </div>
      <vou-assign-list [path]="base().concat(['then'])" [data]="node()['then'] ?? {}" label="then" />
    </section>
    <section class="blk else" [class.ran]="outcome() === 'else'" [class.off]="!hasElse()" aria-labelledby="lbl-else">
      <div class="lbl row" id="lbl-else">
        @if (hasElse()) {
          <button class="icon-btn fold" (click)="elseOpen.set(!elseOpen())" [attr.aria-expanded]="elseOpen()" [attr.aria-label]="elseOpen() ? 'Recolher senão' : 'Expandir senão'" data-testid="fold-else">
            <vou-icon [name]="elseOpen() ? 'expand_more' : 'chevron_right'" />
          </button>
        }
        <span title="else">Senão <span class="hint-k mono">else</span></span>
        @if (outcome() === 'else') { <span class="ran-l" data-testid="rule-ran-else">entrou aqui na simulação</span> }
        @if (hasElse() && !elseOpen()) { <span class="muted cnt">{{ elseCount() }} {{ elseCount() === 1 ? 'atribuição' : 'atribuições' }}</span> }
        <span class="grow"></span>
        <label class="chk"><input type="checkbox" [checked]="hasElse()" (change)="toggleElse($any($event.target).checked)" data-testid="toggle-else" /> usar senão</label>
      </div>
      @if (hasElse() && elseOpen()) { <vou-assign-list [path]="base().concat(['else'])" [data]="node()['else'] ?? {}" label="else" /> }
      @if (!hasElse()) { <p class="muted off-t">Sem senão: quando a condição é falsa, nada é atribuído.</p> }
    </section>
  `,
  styles: `
    .blk { position: relative; padding: 2px 0 2px 14px; margin-bottom: 16px; }
    .blk::before { content: ''; position: absolute; left: 0; top: 2px; bottom: 2px; width: 3px; border-radius: 2px; background: var(--vou-line); }
    .when::before { background: var(--vou-if); box-shadow: inset 0 0 0 1px var(--vou-if-text); opacity: .7; }
    .then::before { background: var(--vou-then-text); opacity: .5; }
    .else::before { background: var(--vou-then-text); opacity: .25; }
    .blk.ran::before { background: var(--vou-success); opacity: 1; box-shadow: none; }
    .blk:last-child { margin-bottom: 0; }
    .lbl { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--vou-text-strong); margin-bottom: 6px; min-height: 26px; }
    .hint-k { font-size: 12px; font-weight: 400; color: var(--vou-text-faint); }
    .ran-l { font-size: 12px; font-weight: 500; color: var(--vou-success); background: var(--vou-success-soft); border-radius: 999px; padding: 1px 8px; }
    .fold { margin-left: -6px; width: 22px; height: 22px; }
    .cnt { font-size: 12px; font-weight: 400; }
    .grow { flex: 1; }
    .chk { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 400; color: var(--vou-text); }
    .off-t { margin: 0; font-size: 12px; }
    .msg { font-size: 12px; margin-top: 4px; }
  `,
})
export class RuleEditor {
  readonly state = inject(AppState);
  readonly index = input.required<number>();
  readonly node = input.required<Record<string, any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  readonly base = computed(() => ['flow', this.index()] as (string | number)[]);
  readonly elseOpen = signal(true);
  /** Ramo que a simulação atual tomou neste nó. */
  readonly outcome = computed(() => nodeEntry(this.state.highlight(), this.node()['id'])?.outcome ?? '');
  readonly elseCount = computed(() => Object.keys(this.node()['else'] ?? {}).length);
  hasElse() {
    return this.node()['else'] !== undefined;
  }
  diags(attr: string) {
    return this.state.diagByPath().get(formatPath(this.base().concat([attr]))) ?? [];
  }
  toggleElse(on: boolean) {
    if (!on) return this.state.policy.delete(this.base().concat(['else']));
    const f = this.state.contract().find((c) => c.ns !== 'input');
    this.state.policy.setValue(this.base().concat(['else']), f ? { [`${f.ns}.${f.name}`]: f.type === 'bool' ? false : f.type === 'string' || f.type === 'enum' ? '""' : 0 } : {});
  }
}

@Component({
  selector: 'vou-expression-editor',
  imports: [AssignList],
  template: `
    <div class="lbl" title="set">Atribuir <span class="hint-k mono">set</span></div>
    <vou-assign-list [path]="base().concat(['set'])" [data]="node()['set'] ?? {}" label="set" />
  `,
  styles: `.lbl { font-size: 13px; font-weight: 600; color: var(--vou-text-strong); margin-bottom: 6px; } .hint-k { font-size: 12px; font-weight: 400; color: var(--vou-text-faint); margin-left: 4px; }`,
})
export class ExpressionNodeEditor {
  readonly index = input.required<number>();
  readonly node = input.required<Record<string, any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  readonly base = computed(() => ['flow', this.index()] as (string | number)[]);
}
