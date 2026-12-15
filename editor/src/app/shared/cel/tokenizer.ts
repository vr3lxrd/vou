/** Tokenizer do subconjunto CEL do vou (usado pelo destaque e pelo rename). */

export type TokenType = 'space' | 'ident' | 'number' | 'string' | 'op' | 'punct' | 'unknown';

export interface Token {
  type: TokenType;
  text: string;
  from: number;
  to: number;
}

export const NAMESPACES = ['input', 'var', 'output'] as const;
export const FUNCTIONS = ['min', 'max', 'abs', 'round'] as const;
export const KEYWORDS = ['true', 'false', 'in'] as const;

// ordem importa: operadores de dois caracteres antes dos de um
const OPS = ['&&', '||', '==', '!=', '<=', '>=', '+', '-', '*', '/', '<', '>', '!', '?', ':'];
const PUNCT = ['(', ')', '[', ']', ',', '.'];

export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  const push = (type: TokenType, to: number) => {
    out.push({ type, text: src.slice(i, to), from: i, to });
    i = to;
  };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      let j = i + 1;
      while (j < src.length && /\s/.test(src[j])) j++;
      push('space', j);
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      push('string', Math.min(j + 1, src.length));
    } else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(src.slice(i))!;
      push('number', i + m[0].length);
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      push('ident', j);
    } else {
      const op = OPS.find((o) => src.startsWith(o, i));
      if (op) push('op', i + op.length);
      else if (PUNCT.includes(c)) push('punct', i + 1);
      else push('unknown', i + 1);
    }
  }
  return out;
}

/** Uma referência `namespace.nome` encontrada no texto. */
export interface RefToken {
  ns: string;
  name: string;
  from: number;
  to: number;
}

/** Encontra referências `ns.nome` exatas, ignorando strings e membros (`x.input.a`). */
export function findRefs(src: string): RefToken[] {
  const toks = tokenize(src).filter((t) => t.type !== 'space');
  const refs: RefToken[] = [];
  for (let k = 0; k + 2 < toks.length; k++) {
    const [a, dot, b] = [toks[k], toks[k + 1], toks[k + 2]];
    if (a.type === 'ident' && (NAMESPACES as readonly string[]).includes(a.text) && dot.text === '.' && dot.type === 'punct' && b.type === 'ident') {
      const prev = toks[k - 1];
      if (prev && prev.type === 'punct' && prev.text === '.') continue; // x.input.a
      refs.push({ ns: a.text, name: b.text, from: a.from, to: b.to });
    }
  }
  return refs;
}

/** Substitui `oldNs.oldName` por `newNs.newName` apenas em referências exatas. */
export function renameRef(src: string, oldRef: string, newRef: string): string {
  const refs = findRefs(src).filter((r) => `${r.ns}.${r.name}` === oldRef);
  let out = src;
  for (const r of refs.reverse()) out = out.slice(0, r.from) + newRef + out.slice(r.to);
  return out;
}
