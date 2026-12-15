import { computed, signal } from '@angular/core';
import { Document, Pair, Scalar, YAMLMap, YAMLSeq, isMap, isScalar, isSeq, parseDocument, visit, Node as YNode } from 'yaml';

export type Format = 'yaml' | 'json';
export type Path = (string | number)[];

/** Erro de parse com a linha, quando conhecida. */
export class DocParseError extends Error {
  constructor(message: string, readonly line?: number) {
    super(message);
  }
}

// --- números com o texto original preservado ---------------------------------
// A lib `yaml` reescreve números a partir do valor JS (perde dígitos além de 17
// e muda `1e3`). Estas tags mantêm o texto original de números não alterados,
// o que é essencial para decimais exatos.
const num = (v: string) => Number(v.replace(/_/g, ''));
const keepNumber = (tag: string, test: RegExp) => ({
  tag,
  test,
  default: true,
  identify: (v: unknown) => typeof v === 'number',
  resolve(str: string) {
    const n = new Scalar(num(str));
    n.source = str;
    return n;
  },
  stringify(node: Scalar) {
    return typeof node.source === 'string' && num(node.source) === node.value ? node.source : String(node.value);
  },
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const customTags = (tags: any[]) => [
  keepNumber('tag:yaml.org,2002:float', /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*(?:[eE][-+]?[0-9]+)?$/),
  keepNumber('tag:yaml.org,2002:float', /^[-+]?[0-9][0-9_]*(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/),
  keepNumber('tag:yaml.org,2002:int', /^[-+]?[0-9][0-9_]*$/),
  ...tags,
];

const NUMBER_RE = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

/** Converte o texto digitado num escalar: número, booleano ou texto. */
export function scalarFromText(text: string, forceString = false): Scalar {
  if (!forceString) {
    if (NUMBER_RE.test(text)) {
      const n = new Scalar(Number(text));
      n.source = text;
      return n;
    }
    if (text === 'true' || text === 'false') return new Scalar(text === 'true');
  }
  return new Scalar(text);
}

/** Texto de um valor de visão para um campo de texto: booleanos viram 'true'/'false' (senão o campo fica vazio). */
export function viewText(v: unknown): string {
  return v === undefined || v === null ? '' : String(v);
}

/** Modelo de visão: números viram o texto original; o resto vira JS comum. */
export function toView(node: unknown): unknown {
  if (isMap(node)) {
    const o: Record<string, unknown> = {};
    for (const p of node.items) o[String(isScalar(p.key) ? p.key.value : p.key)] = toView(p.value);
    return o;
  }
  if (isSeq(node)) return node.items.map(toView);
  if (isScalar(node)) {
    if (typeof node.value === 'number') return typeof node.source === 'string' ? node.source : String(node.value);
    return node.value;
  }
  return node ?? null;
}

function toJson(node: unknown, indent: string): string {
  const next = indent + '  ';
  if (isMap(node)) {
    if (!node.items.length) return '{}';
    const parts = node.items.map(
      (p) => `${next}${JSON.stringify(String(isScalar(p.key) ? p.key.value : p.key))}: ${toJson(p.value, next)}`,
    );
    return `{\n${parts.join(',\n')}\n${indent}}`;
  }
  if (isSeq(node)) {
    if (!node.items.length) return '[]';
    return `[\n${node.items.map((i) => next + toJson(i, next)).join(',\n')}\n${indent}]`;
  }
  if (isScalar(node)) {
    if (typeof node.value === 'number') return typeof node.source === 'string' && num(node.source) === node.value ? node.source : String(node.value);
    return JSON.stringify(node.value ?? null);
  }
  return 'null';
}

/**
 * Documento (política ou testes) com `yaml.Document` como fonte única de
 * verdade. Toda edição é uma operação por caminho; comentários e ordem das
 * chaves dos trechos não alterados são preservados.
 */
export class DocStore {
  private doc: Document = new Document({});
  private readonly _version = signal(0);
  readonly format = signal<Format>('yaml');
  readonly fileName = signal<string>('');
  readonly dirty = signal(false);
  /** Muda a cada edição: dependência de tudo que é derivado do documento. */
  readonly version = this._version.asReadonly();
  readonly loaded = signal(false);

  /** Visão JS do documento (números como texto original). */
  readonly view = computed<Record<string, unknown>>(() => {
    this._version();
    const v = toView(this.doc.contents);
    return (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  });

  /** Texto serializado no formato de origem — é o que vai para o `check`. */
  readonly text = computed(() => {
    this._version();
    return this.serialize();
  });

  load(text: string, format: Format, fileName = '') {
    const doc = parseDocument(text, { customTags, keepSourceTokens: false, prettyErrors: true });
    if (doc.errors.length) {
      const e = doc.errors[0];
      throw new DocParseError(e.message.split('\n')[0], e.linePos?.[0]?.line);
    }
    if (format === 'json') {
      try {
        JSON.parse(text);
      } catch (e) {
        throw new DocParseError('JSON inválido: ' + (e as Error).message, jsonErrorLine(text, e as Error));
      }
    }
    if (!isMap(doc.contents)) throw new DocParseError('o documento deve ser um objeto');
    this.doc = doc;
    this.format.set(format);
    this.fileName.set(fileName);
    this.dirty.set(false);
    this.loaded.set(true);
    this._version.update((v) => v + 1);
  }

  private serialize(): string {
    if (this.format() === 'json') return toJson(this.doc.contents, '') + '\n';
    return this.doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  }

  markSaved(fileName?: string) {
    if (fileName !== undefined) this.fileName.set(fileName);
    this.dirty.set(false);
  }

  private touch() {
    this.dirty.set(true);
    this._version.update((v) => v + 1);
  }

  // --- leitura ---------------------------------------------------------------
  has(path: Path): boolean {
    return this.doc.hasIn(path);
  }

  get(path: Path): unknown {
    return toView(this.doc.getIn(path, true));
  }

  length(path: Path): number {
    const n = this.doc.getIn(path, true);
    return isSeq(n) ? n.items.length : isMap(n) ? n.items.length : 0;
  }

  keys(path: Path): string[] {
    const n = path.length ? this.doc.getIn(path, true) : this.doc.contents;
    return isMap(n) ? n.items.map((p) => String(isScalar(p.key) ? p.key.value : p.key)) : [];
  }

  // --- escrita ---------------------------------------------------------------
  /** Grava o texto como escalar (número/booleano/texto). */
  setText(path: Path, text: string, forceString = false) {
    this.ensureParents(path);
    this.doc.setIn(path, scalarFromText(text, forceString));
    this.touch();
  }

  setBool(path: Path, value: boolean) {
    this.ensureParents(path);
    this.doc.setIn(path, new Scalar(value));
    this.touch();
  }

  /** Grava um valor arbitrário (objeto/lista/escalar JS). */
  setValue(path: Path, value: unknown) {
    this.ensureParents(path);
    this.doc.setIn(path, this.doc.createNode(value));
    this.touch();
  }

  delete(path: Path) {
    if (this.doc.hasIn(path)) {
      this.doc.deleteIn(path);
      this.touch();
    }
  }

  /** Insere em uma sequência (índice omitido = final). Cria a sequência se preciso. */
  insert(path: Path, value: unknown, index?: number, flow = false) {
    const seq = this.seqAt(path, true);
    const node = this.doc.createNode(value, { flow }) as YNode;
    seq.items.splice(index ?? seq.items.length, 0, node);
    this.touch();
  }

  remove(path: Path, index: number) {
    const seq = this.seqAt(path, false);
    if (seq && index >= 0 && index < seq.items.length) {
      seq.items.splice(index, 1);
      this.touch();
    }
  }

  /** Move o item `from` para a posição `to` (preserva comentários do nó). */
  move(path: Path, from: number, to: number) {
    const seq = this.seqAt(path, false);
    if (!seq || from === to || from < 0 || to < 0 || from >= seq.items.length || to >= seq.items.length) return;
    const [item] = seq.items.splice(from, 1);
    seq.items.splice(to, 0, item);
    this.touch();
  }

  duplicate(path: Path, index: number, patch?: (copy: unknown) => void) {
    const seq = this.seqAt(path, false);
    if (!seq) return;
    const copy = seq.items[index] && (seq.items[index] as YNode).clone();
    if (!copy) return;
    seq.items.splice(index + 1, 0, copy);
    patch?.(copy);
    this.touch();
  }

  /** Define uma chave de mapa; `index` controla a posição quando é nova. */
  setKey(path: Path, key: string, value: unknown, index?: number) {
    const map = this.mapAt(path, true);
    const node = this.doc.createNode(value);
    const existing = map.items.find((p) => keyOf(p) === key);
    if (existing) existing.value = node;
    else map.items.splice(index ?? map.items.length, 0, new Pair(new Scalar(key), node));
    this.touch();
  }

  deleteKey(path: Path, key: string) {
    const map = this.mapAt(path, false);
    if (!map) return;
    const i = map.items.findIndex((p) => keyOf(p) === key);
    if (i >= 0) {
      map.items.splice(i, 1);
      this.touch();
    }
  }

  /** Renomeia uma chave mantendo a posição e os comentários. */
  renameKey(path: Path, oldKey: string, newKey: string) {
    const map = this.mapAt(path, false);
    const pair = map?.items.find((p) => keyOf(p) === oldKey);
    if (!pair) return;
    if (isScalar(pair.key)) pair.key.value = newKey;
    else pair.key = new Scalar(newKey);
    this.touch();
  }

  moveKey(path: Path, key: string, to: number) {
    const map = this.mapAt(path, false);
    if (!map) return;
    const from = map.items.findIndex((p) => keyOf(p) === key);
    if (from < 0 || from === to) return;
    const [p] = map.items.splice(from, 1);
    map.items.splice(to, 0, p);
    this.touch();
  }

  /**
   * Aplica `fn` a todo escalar de texto (valores e chaves) sob `path`,
   * ignorando chaves em `skipKeys`. Retorna se algo mudou.
   */
  mapStrings(path: Path, fn: (s: string) => string, skipKeys: string[] = []): boolean {
    const root = path.length ? this.doc.getIn(path, true) : this.doc.contents;
    if (!root || typeof root !== 'object') return false;
    let changed = false;
    visit(root as YNode, {
      Pair(_k, pair) {
        if (isScalar(pair.key) && skipKeys.includes(String(pair.key.value))) return visit.SKIP;
        return undefined;
      },
      Scalar(_k, node) {
        if (typeof node.value === 'string') {
          const out = fn(node.value);
          if (out !== node.value) {
            node.value = out;
            changed = true;
          }
        }
      },
    });
    if (changed) this.touch();
    return changed;
  }

  // --- internos ---------------------------------------------------------------
  private ensureParents(path: Path) {
    for (let i = 1; i < path.length; i++) {
      const parent = path.slice(0, i);
      if (!this.doc.hasIn(parent) && typeof path[i] === 'string') this.doc.setIn(parent, this.doc.createNode({}));
    }
  }

  private seqAt(path: Path, create: boolean): YAMLSeq {
    let n = this.doc.getIn(path, true);
    if (!isSeq(n) && create) {
      this.ensureParents(path);
      this.doc.setIn(path, this.doc.createNode([]));
      n = this.doc.getIn(path, true);
    }
    return n as YAMLSeq;
  }

  private mapAt(path: Path, create: boolean): YAMLMap {
    let n = path.length ? this.doc.getIn(path, true) : this.doc.contents;
    if (!isMap(n) && create) {
      this.ensureParents(path);
      this.doc.setIn(path, this.doc.createNode({}));
      n = this.doc.getIn(path, true);
    }
    return n as YAMLMap;
  }
}

function keyOf(p: Pair): string {
  return String(isScalar(p.key) ? p.key.value : p.key);
}

/** Linha do primeiro erro de sintaxe JSON (busca binária pelo menor prefixo inválido). */
function jsonErrorLine(text: string, e: Error): number | undefined {
  const m = /position (\d+)/.exec(e.message);
  if (m) return text.slice(0, Number(m[1])).split('\n').length;
  const early = (i: number) => {
    try {
      JSON.parse(text.slice(0, i));
      return false;
    } catch (err) {
      return !/end of JSON input|unterminated/i.test((err as Error).message);
    }
  };
  let lo = 1;
  let hi = text.length;
  if (!early(hi)) return text.split('\n').length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (early(mid)) hi = mid;
    else lo = mid + 1;
  }
  return text.slice(0, lo).split('\n').length;
}
