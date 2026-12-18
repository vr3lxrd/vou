import dictJson from './cel-syntax.json';
import { SyntaxDict, SyntaxEntry, SyntaxFilter, filterEntries, inlineCode, normalize } from './syntax-filter';

const dict = dictJson as unknown as SyntaxDict;

const entry = (id: string, over: Partial<SyntaxEntry> = {}): SyntaxEntry => ({
  id,
  categoria: 'operadores',
  titulo: id,
  sintaxe: '',
  descricao: '',
  status: 'aceito',
  cobre: [],
  exemplos: [{ cel: '1', esperado: 'aceita' }],
  ...over,
});

const none: SyntaxFilter = { query: '', categoria: '', status: '' };

describe('syntax-filter', () => {
  it('normaliza maiúsculas e acentos', () => {
    expect(normalize('ARREDONDAMENTO Ação')).toBe('arredondamento acao');
  });

  it('sem filtro devolve tudo, na ordem do dicionário', () => {
    const es = [entry('a'), entry('b'), entry('c')];
    expect(filterEntries(es, none).map((e) => e.id)).toEqual(['a', 'b', 'c']);
  });

  it('busca em título, sintaxe e descrição, sem distinção de maiúsculas e acentos', () => {
    const es = [
      entry('t', { titulo: 'Divisão' }),
      entry('s', { sintaxe: 'round(x, n)' }),
      entry('d', { descricao: 'Modo de arredondamento da política' }),
      entry('x', { observacao: 'arredondamento só na observação' }),
    ];
    const ids = (q: string) => filterEntries(es, { ...none, query: q }).map((e) => e.id);
    expect(ids('divisao')).toEqual(['t']);
    expect(ids('ROUND')).toEqual(['s']);
    expect(ids('arredondamento')).toEqual(['d']);
    expect(ids('ARREDONDAMENTO')).toEqual(['d']);
    expect(ids('politica')).toEqual(['d']);
    expect(ids('  ')).toEqual(['t', 's', 'd', 'x']);
  });

  it('com busca, entradas cujo título casa vêm primeiro', () => {
    const es = [entry('a', { titulo: 'outro', descricao: 'usa min' }), entry('b', { titulo: 'min' })];
    expect(filterEntries(es, { ...none, query: 'min' }).map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('combina categoria, status e busca', () => {
    const es = [
      entry('op-ok', { categoria: 'operadores', status: 'aceito', titulo: 'soma' }),
      entry('op-rej', { categoria: 'operadores', status: 'rejeitado', titulo: 'modulo' }),
      entry('fn-rej', { categoria: 'funcoes', status: 'rejeitado', titulo: 'size' }),
    ];
    const ids = (f: Partial<SyntaxFilter>) =>
      filterEntries(es, { ...none, ...f }).map((e) => e.id);
    expect(ids({ categoria: 'operadores' })).toEqual(['op-ok', 'op-rej']);
    expect(ids({ status: 'rejeitado' })).toEqual(['op-rej', 'fn-rej']);
    expect(ids({ categoria: 'operadores', status: 'rejeitado' })).toEqual(['op-rej']);
    expect(ids({ categoria: 'operadores', status: 'rejeitado', query: 'soma' })).toEqual([]);
  });

  it('divide texto com crases em segmentos de código', () => {
    expect(inlineCode('use `in` com lista')).toEqual([
      { code: false, text: 'use ' },
      { code: true, text: 'in' },
      { code: false, text: ' com lista' },
    ]);
    expect(inlineCode('sem código')).toEqual([{ code: false, text: 'sem código' }]);
  });
});

describe('cel-syntax.json', () => {
  it('documenta a versão do cel-go e tem categorias válidas', () => {
    expect(dict.versao_celgo).toMatch(/^v\d+\.\d+\.\d+$/);
    const cats = new Set(dict.categorias.map((c) => c.id));
    for (const e of dict.entradas) expect(cats.has(e.categoria)).withContext(e.id).toBeTrue();
  });

  it('cada entrada tem status e ao menos um exemplo', () => {
    for (const e of dict.entradas) {
      expect(['aceito', 'rejeitado']).withContext(e.id).toContain(e.status);
      expect(e.exemplos.length).withContext(e.id).toBeGreaterThan(0);
    }
  });

  it('busca "min" traz a função min primeiro, com sintaxe e exemplo', () => {
    const [first] = filterEntries(dict.entradas, { ...none, query: 'min' });
    expect(first.id).toBe('fn-min');
    expect(first.sintaxe).toContain('min(a, b');
  });

  it('busca "exists" traz a macro rejeitada com "construção não suportada"', () => {
    const e = filterEntries(dict.entradas, { ...none, query: 'exists' }).find((x) => x.id === 'mac-exists');
    expect(e?.status).toBe('rejeitado');
    expect(e?.exemplos.some((x) => x.erro?.includes('construção não suportada'))).toBeTrue();
  });

  it('operadores rejeitados incluem % e indexação, e só operadores', () => {
    const es = filterEntries(dict.entradas, { query: '', categoria: 'operadores', status: 'rejeitado' });
    expect(es.map((e) => e.id)).toEqual(jasmine.arrayContaining(['op-modulo', 'op-indexacao']));
    expect(es.every((e) => e.categoria === 'operadores' && e.status === 'rejeitado')).toBeTrue();
  });

  it('busca sem acento encontra a seção de decimais', () => {
    const ids = filterEntries(dict.entradas, { ...none, query: 'ARREDONDAMENTO' }).map((e) => e.id);
    expect(ids).toEqual(jasmine.arrayContaining(['dec-round', 'dec-modo-politica']));
  });
});
