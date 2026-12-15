import { DocParseError, DocStore } from './doc-store';

const YAML_POLICY = `# Política de crédito
apiVersion: vou/v1
kind: Policy
metadata: {product: p, version: "1"}   # id do produto
rounding: half_up
on_unresolved: default
# contratos de entrada
inputs:
  score: {type: decimal}   # score
  pa: {type: decimal}
outputs:
  taxa: {type: decimal, default: 0.1234567890123456789012345}
flow:
  # primeira regra
  - id: a
    type: rule
    when: input.score > 0.6
    then: {output.taxa: 0.10}
  # tabela de grades
  - id: grade
    type: decision_table
    hit_policy: first
    inputs: [input.score]
    outputs: [output.taxa]
    rules:
      - ["> 0.6", 0.12]   # linha boa
      - ["-", 0.18]
  - id: b
    type: expression
    set: {output.taxa: "min(output.taxa, 0.25)"}
`;

function load(text = YAML_POLICY, format: 'yaml' | 'json' = 'yaml') {
  const s = new DocStore();
  s.load(text, format);
  return s;
}

describe('DocStore', () => {
  it('serializa sem alterações idêntico ao original (comentários, ordem e números)', () => {
    expect(load().text()).toBe(YAML_POLICY.replace(/(\S) +#/g, '$1 #'));
  });

  it('preserva o texto de decimais longos e zeros à direita', () => {
    const s = load();
    expect(s.get(['outputs', 'taxa', 'default'])).toBe('0.1234567890123456789012345');
    expect(s.get(['flow', 0, 'then', 'output.taxa'])).toBe('0.10');
    s.setText(['rounding'], 'half_even');
    expect(s.text()).toContain('0.1234567890123456789012345');
    expect(s.text()).toContain('output.taxa: 0.10');
  });

  it('editar uma célula mantém os comentários', () => {
    const s = load();
    s.setText(['flow', 1, 'rules', 0, 1], '0.15');
    const t = s.text();
    expect(t).toContain('# Política de crédito');
    expect(t).toContain('# contratos de entrada');
    expect(t).toContain('# primeira regra');
    expect(t).toContain('# tabela de grades');
    expect(t).toContain('# linha boa');
    expect(t).toContain('0.15');
    expect(s.dirty()).toBe(true);
  });

  it('mover nós leva o comentário junto', () => {
    const s = load();
    s.move(['flow'], 1, 2);
    const t = s.text();
    expect(t.indexOf('id: b')).toBeLessThan(t.indexOf('id: grade'));
    expect(t.indexOf('# tabela de grades')).toBeGreaterThan(t.indexOf('id: b'));
    expect(t.indexOf('# tabela de grades')).toBeLessThan(t.indexOf('id: grade'));
  });

  it('insere, duplica e remove em sequências', () => {
    const s = load();
    s.insert(['flow', 1, 'rules'], ['> 1', 0.2], 1);
    expect(s.length(['flow', 1, 'rules'])).toBe(3);
    s.remove(['flow', 1, 'rules'], 1);
    expect(s.length(['flow', 1, 'rules'])).toBe(2);
    s.duplicate(['flow'], 0);
    expect(s.length(['flow'])).toBe(4);
    expect((s.view()['flow'] as { id: string }[])[1].id).toBe('a');
  });

  it('setKey/renameKey/moveKey mantêm a ordem das chaves', () => {
    const s = load();
    s.setKey(['inputs'], 'canal', { type: 'string' });
    s.renameKey(['inputs'], 'pa', 'pre_aprovado');
    expect(s.keys(['inputs'])).toEqual(['score', 'pre_aprovado', 'canal']);
    s.moveKey(['inputs'], 'canal', 0);
    expect(s.keys(['inputs'])).toEqual(['canal', 'score', 'pre_aprovado']);
    s.deleteKey(['inputs'], 'canal');
    expect(s.keys(['inputs'])).toEqual(['score', 'pre_aprovado']);
  });

  it('setText infere número, booleano e texto', () => {
    const s = load();
    s.setText(['flow', 0, 'then', 'output.taxa'], '0.5');
    s.setText(['flow', 0, 'when'], 'true');
    s.setText(['flow', 0, 'id'], '123', true);
    expect(s.text()).toMatch(/output\.taxa: 0\.5/);
    expect(s.text()).toMatch(/when: true/);
    expect(s.text()).toMatch(/id: "123"/);
  });

  it('JSON: salva com 2 espaços, números exatos e sem perder ordem', () => {
    const json = '{"apiVersion":"vou/v1","x":{"a":0.1200,"b":[1,2]},"y":"t"}';
    const s = load(json, 'json');
    s.setText(['y'], 'u');
    expect(s.text()).toBe('{\n  "apiVersion": "vou/v1",\n  "x": {\n    "a": 0.1200,\n    "b": [\n      1,\n      2\n    ]\n  },\n  "y": "u"\n}\n');
  });

  it('recusa YAML e JSON malformados com a linha', () => {
    expect(() => load('a: [1, 2\nb: 3')).toThrowError(DocParseError);
    try {
      load('{"a": 1,\n "b": }', 'json');
      fail('deveria falhar');
    } catch (e) {
      expect(e).toBeInstanceOf(DocParseError);
      expect((e as DocParseError).line).toBeGreaterThan(0);
    }
  });

  it('mapStrings troca textos de valores e chaves, ignorando chaves puladas', () => {
    const s = load();
    const changed = s.mapStrings(['flow'], (t) => t.replace('output.taxa', 'output.juros'), ['id']);
    expect(changed).toBe(true);
    expect(s.text()).toContain('output.juros: 0.10');
    expect(s.text()).toContain('min(output.juros');
  });

  it('view usa o texto dos números e o texto salvo reabre igual', () => {
    const s = load();
    s.setText(['flow', 1, 'rules', 1, 0], '-');
    const again = load(s.text());
    expect(again.text()).toBe(s.text());
  });
});
