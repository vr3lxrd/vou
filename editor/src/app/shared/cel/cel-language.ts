import { HighlightStyle, StreamLanguage, StreamParser, syntaxHighlighting } from '@codemirror/language';
import { Completion, CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';
import { tags as t } from '@lezer/highlight';
import { ContractField } from '../../core/models';
import { FUNCTIONS, KEYWORDS, NAMESPACES } from './tokenizer';

interface State {
  /** tokens anteriores significativos (para reconhecer `ns.nome`). */
  prev: string[];
}

const ns = NAMESPACES as readonly string[];
const fns = FUNCTIONS as readonly string[];
const kws = KEYWORDS as readonly string[];

const parser: StreamParser<State> = {
  name: 'vou-cel',
  startState: () => ({ prev: [] }),
  token(stream, state) {
    if (stream.eatSpace()) return null;
    const remember = (tok: string) => {
      state.prev = [...state.prev.slice(-2), tok];
    };
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'(?:[^'\\]|\\.)*'?/)) {
      remember('string');
      return 'string';
    }
    if (stream.match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/)) {
      remember('number');
      return 'number';
    }
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const w = stream.current();
      const [p2, p1] = [state.prev[state.prev.length - 2], state.prev[state.prev.length - 1]];
      remember(w);
      if (p1 === '.' && p2 && ns.includes(p2)) return 'propertyName';
      if (ns.includes(w) && stream.peek() === '.') return 'typeName';
      if (kws.includes(w)) return w === 'in' ? 'keyword' : 'atom';
      if (fns.includes(w) && stream.peek() === '(') return 'variableName.function';
      return 'variableName';
    }
    if (stream.match(/^(?:&&|\|\||==|!=|<=|>=|[-+*/<>!?:])/)) {
      remember('op');
      return 'operator';
    }
    const c = stream.next();
    remember(c ?? '');
    return c === '(' || c === ')' || c === '[' || c === ']' ? 'bracket' : 'punctuation';
  },
};

export const celLanguage = StreamLanguage.define(parser);

const style = HighlightStyle.define([
  { tag: t.typeName, color: '#7b3fb0', fontWeight: '600' },
  { tag: t.propertyName, color: '#14588c' },
  { tag: t.string, color: '#1a7f37' },
  { tag: t.number, color: '#b45309' },
  { tag: t.operator, color: '#667085' },
  { tag: t.keyword, color: '#7b3fb0' },
  { tag: t.atom, color: '#b45309' },
  { tag: t.function(t.variableName), color: '#0b6e99' },
]);

export const celHighlight = syntaxHighlighting(style);

/** Autocomplete alimentado pelo contrato atual e pelas funções do vou. */
export function celCompletions(getContract: () => ContractField[]): CompletionSource {
  return (ctx: CompletionContext): CompletionResult | null => {
    const dotted = ctx.matchBefore(/\b(?:input|var|output)\.[A-Za-z0-9_]*$/);
    if (dotted) {
      const nsName = dotted.text.slice(0, dotted.text.indexOf('.'));
      const from = dotted.from + nsName.length + 1;
      const options: Completion[] = getContract()
        .filter((f) => f.ns === nsName)
        .map((f) => ({
          label: f.name,
          type: 'property',
          detail: f.type === 'enum' ? `enum(${(f.values ?? []).join('|')})` : f.type,
        }));
      return { from, options, validFor: /^[A-Za-z0-9_]*$/ };
    }
    const word = ctx.matchBefore(/[A-Za-z_][A-Za-z0-9_]*$/);
    if (!word && !ctx.explicit) return null;
    const options: Completion[] = [
      ...NAMESPACES.map((n) => ({ label: n, apply: n + '.', type: 'namespace', detail: 'namespace' })),
      ...FUNCTIONS.map((f) => ({ label: f, apply: f + '(', type: 'function', detail: f === 'round' ? '(x, casas[, modo])' : f === 'abs' ? '(x)' : '(a, b, …)' })),
      ...KEYWORDS.map((k) => ({ label: k, type: 'keyword' })),
    ];
    return { from: word ? word.from : ctx.pos, options, validFor: /^[A-Za-z_][A-Za-z0-9_]*$/ };
  };
}

/** Autocomplete de alvos de atribuição (var.* e output.*), para o cabeçalho de resultado. */
export function targetCompletions(getContract: () => ContractField[]): CompletionSource {
  return (ctx: CompletionContext): CompletionResult | null => {
    const word = ctx.matchBefore(/[A-Za-z0-9_.]*$/);
    if (!word || (word.from === word.to && !ctx.explicit)) return null;
    const options: Completion[] = getContract()
      .filter((f) => f.ns !== 'input')
      .map((f) => ({ label: `${f.ns}.${f.name}`, type: 'property', detail: f.type }));
    return { from: word.from, options, validFor: /^[A-Za-z0-9_.]*$/ };
  };
}
