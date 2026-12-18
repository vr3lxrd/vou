import { Injectable, computed, inject } from '@angular/core';
import { defaultFor } from '../views/assign-list';
import { AppState } from './app-state';
import { scalarFromText } from './doc-store';
import { TraceEntry } from './models';

export type FlowNode = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type NodeKind = 'rule' | 'decision_table' | 'expression';

const ID_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export const KIND_LABEL: Record<string, string> = { rule: 'Regra', decision_table: 'Tabela de decisão', expression: 'Expressão' };
export const KIND_ICON: Record<string, string> = { rule: 'call_split', decision_table: 'table_chart', expression: 'function' };

/** Entrada do trace que corresponde a um nó (ignora defaults e arredondamentos). */
export function nodeEntry(trace: TraceEntry[] | null | undefined, id: string): TraceEntry | undefined {
  return trace?.find((t) => t.id === id && t.type !== 'default' && t.type !== 'rounding');
}

/** O que o nó fez na simulação, em português; linhas contadas a partir de 1. */
export function stepText(e: TraceEntry): string {
  switch (e.type) {
    case 'rule':
      return e.outcome === 'then' ? 'então' : e.outcome === 'else' ? 'senão' : e.outcome === 'skipped' ? 'pulado' : e.outcome;
    case 'decision_table':
      return e.outcome === 'row' ? `linha ${(e.row ?? 0) + 1}` : 'nenhuma linha';
    case 'expression': {
      const vals = Object.values(e.assignments ?? {});
      return vals.length === 1 && (typeof vals[0] === 'string' || typeof vals[0] === 'number' || typeof vals[0] === 'boolean') ? String(vals[0]) : 'aplicado';
    }
    default:
      return e.outcome;
  }
}

/** O nó não fez nada nesta simulação (ramo pulado ou nenhuma linha). */
export function stepIdle(e: TraceEntry): boolean {
  return e.outcome === 'skipped' || e.outcome === 'no_match';
}

/** Operações sobre a lista de nós do flow, usadas pelo pipeline e pelo editor do nó. */
@Injectable({ providedIn: 'root' })
export class FlowOps {
  private readonly state = inject(AppState);
  readonly nodes = computed<FlowNode[]>(() => ((this.state.policy.view()['flow'] as FlowNode[]) ?? []).map((n) => n ?? {}));
  readonly sel = computed(() => Math.max(0, Math.min(this.state.selectedNode(), this.nodes().length - 1)));
  readonly current = computed(() => this.nodes()[this.sel()] ?? null);

  select(i: number) {
    this.state.selectedNode.set(i);
    this.state.section.set('flow');
  }

  idError(i: number, id: string): string {
    if (!ID_RE.test(id)) return 'id inválido';
    if (this.nodes().some((n, j) => j !== i && n['id'] === id)) return 'id duplicado';
    return '';
  }

  /** Renomeia o nó; devolve a mensagem de erro (vazia se deu certo). */
  rename(i: number, id: string): string {
    const err = this.idError(i, id);
    if (err) return err;
    if (this.nodes()[i]?.['id'] !== id) this.state.policy.setText(['flow', i, 'id'], id, true);
    return '';
  }

  private newId(base: string) {
    const ids = new Set(this.nodes().map((n) => n['id']));
    let i = 1;
    while (ids.has(`${base}_${i}`)) i++;
    return `${base}_${i}`;
  }

  add(type: NodeKind) {
    const out = this.state.contract().find((f) => f.ns === 'output') ?? this.state.contract().find((f) => f.ns === 'var');
    const inp = this.state.contract().find((f) => f.ns === 'input');
    const target = out ? `${out.ns}.${out.name}` : 'output.resultado';
    const val = scalarFromText(String(defaultFor(out?.type ?? 'decimal')));
    let node: Record<string, unknown>;
    if (type === 'rule') node = { id: this.newId('regra'), type, when: 'true', then: { [target]: val } };
    else if (type === 'expression') node = { id: this.newId('expr'), type, set: { [target]: val } };
    else
      node = {
        id: this.newId('tabela'),
        type,
        hit_policy: 'first',
        inputs: [inp ? `input.${inp.name}` : 'input.campo'],
        outputs: [target],
        rules: [[scalarFromText('-'), val]],
      };
    const at = this.nodes().length === 0 ? 0 : this.sel() + 1;
    this.state.policy.insert(['flow'], node, at);
    this.select(at);
  }

  duplicate(i: number) {
    const id = this.newId(String(this.nodes()[i]['id']).replace(/_\d+$/, ''));
    this.state.policy.duplicate(['flow'], i);
    this.state.policy.setText(['flow', i + 1, 'id'], id, true);
    this.select(i + 1);
  }

  remove(i: number) {
    this.state.policy.remove(['flow'], i);
    this.state.selectedNode.set(Math.max(0, Math.min(i, this.nodes().length - 1)));
  }

  move(from: number, to: number) {
    if (to < 0 || to >= this.nodes().length || from === to) return;
    this.state.policy.move(['flow'], from, to);
    this.state.selectedNode.set(to);
  }

  /** Conta diagnósticos de uma severidade no nó i (inclui os campos internos). */
  diagCount(i: number, sev: string): number {
    const p = `flow[${i}]`;
    return this.state.diagnostics().filter((d) => d.severity === sev && (d.path === p || d.path.startsWith(p + '.') || d.path.startsWith(p + '['))).length;
  }

  summary(n: FlowNode): string {
    switch (n['type']) {
      case 'rule':
        return String(n['when'] ?? '');
      case 'decision_table':
        return `${((n['rules'] as unknown[]) ?? []).length} linhas`;
      default:
        return Object.keys(n['set'] ?? {}).join(', ');
    }
  }
}
