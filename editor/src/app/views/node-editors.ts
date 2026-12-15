import { Component, computed, inject, input } from '@angular/core';
import { AppState } from '../core/app-state';
import { formatPath } from '../core/path';
import { TraceEntry } from '../core/models';
import { ExpressionInput } from '../shared/cel/expression-input';
import { AssignList } from './assign-list';

/** Selo com o que a simulação executou neste nó (ramo, linha, aplicado). */
@Component({
  selector: 'vou-trace-badge',
  template: `
    @if (entry(); as e) {
      <span class="b" [class.skip]="e.outcome === 'skipped' || e.outcome === 'no_match'" data-testid="trace-badge">▶ {{ text(e) }}</span>
    }
  `,
  styles: `.b { background: var(--vou-hit-bg); color: var(--vou-hit); border: 1px solid var(--vou-hit); border-radius: 10px; padding: 0 8px; font-size: 12px; } .b.skip { background: #f0f1f3; color: var(--vou-muted); border-color: var(--vou-border); }`,
})
export class TraceBadge {
  private readonly state = inject(AppState);
  readonly nodeId = input.required<string>();
  readonly entry = computed<TraceEntry | undefined>(() => this.state.highlight()?.find((t) => t.id === this.nodeId() && t.type !== 'default' && t.type !== 'rounding'));
  text(e: TraceEntry) {
    if (e.type === 'decision_table') return e.outcome === 'no_match' ? 'nenhuma linha casou' : `linha ${e.row} casou`;
    return e.outcome;
  }
}

@Component({
  selector: 'vou-rule-editor',
  imports: [ExpressionInput, AssignList, TraceBadge],
  template: `
    <div class="head row"><strong>Regra</strong><vou-trace-badge [nodeId]="node()['id']" /></div>
    <div class="blk">
      <div class="lbl">QUANDO (when)</div>
      <vou-expr [value]="node()['when'] ?? ''" (valueChange)="state.policy.setText(base().concat(['when']), $event)"
        [diagnostics]="diags('when')" testId="expr-when" placeholder="expressão booleana" />
      @for (d of diags('when'); track d.message) { <div class="msg err">{{ d.message }}</div> }
    </div>
    <div class="blk">
      <div class="lbl">ENTÃO (then)</div>
      <vou-assign-list [path]="base().concat(['then'])" [data]="node()['then'] ?? {}" label="then" />
    </div>
    <div class="blk">
      <label class="row"><input type="checkbox" [checked]="hasElse()" (change)="toggleElse($any($event.target).checked)" data-testid="toggle-else" /> SENÃO (else)</label>
      @if (hasElse()) { <vou-assign-list [path]="base().concat(['else'])" [data]="node()['else'] ?? {}" label="else" /> }
    </div>
  `,
  styles: `.head { margin-bottom: 8px; } .blk { margin-bottom: 14px; } .lbl { font-size: 11px; color: var(--vou-muted); margin-bottom: 3px; } .msg { font-size: 12px; margin-top: 2px; }`,
})
export class RuleEditor {
  readonly state = inject(AppState);
  readonly index = input.required<number>();
  readonly node = input.required<Record<string, any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  readonly base = computed(() => ['flow', this.index()] as (string | number)[]);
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
  imports: [AssignList, TraceBadge],
  template: `
    <div class="head row"><strong>Expressão</strong><vou-trace-badge [nodeId]="node()['id']" /></div>
    <div class="lbl">ATRIBUIR (set)</div>
    <vou-assign-list [path]="base().concat(['set'])" [data]="node()['set'] ?? {}" label="set" />
  `,
  styles: `.head { margin-bottom: 8px; } .lbl { font-size: 11px; color: var(--vou-muted); margin-bottom: 3px; }`,
})
export class ExpressionNodeEditor {
  readonly index = input.required<number>();
  readonly node = input.required<Record<string, any>>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  readonly base = computed(() => ['flow', this.index()] as (string | number)[]);
}
