import { findRefs, renameRef, tokenize } from './tokenizer';

describe('CEL tokenizer', () => {
  it('classifica os tokens do subconjunto', () => {
    const t = tokenize('min(input.pa, 0.25) >= 12000 && var.x in ["a"]').filter((x) => x.type !== 'space');
    expect(t.map((x) => x.type + ':' + x.text).join(' ')).toContain('ident:min punct:( ident:input punct:. ident:pa');
    expect(t.find((x) => x.text === '0.25')!.type).toBe('number');
    expect(t.find((x) => x.text === '>=')!.type).toBe('op');
    expect(t.find((x) => x.text === '"a"')!.type).toBe('string');
  });

  it('lê números decimais e notação científica', () => {
    expect(tokenize('1e3 .5 12.50').filter((x) => x.type === 'number').map((x) => x.text)).toEqual(['1e3', '.5', '12.50']);
  });

  it('strings com aspas escapadas ficam em um único token', () => {
    const t = tokenize('"a\\"input.pa" == input.x');
    expect(t[0].type).toBe('string');
    expect(findRefs('"a\\"input.pa" == input.x').map((r) => r.name)).toEqual(['x']);
  });
});

describe('rename de referências', () => {
  it('troca só o token exato (input.pa contra input.pa_extra)', () => {
    expect(renameRef('input.pa + input.pa_extra', 'input.pa', 'input.pre')).toBe('input.pre + input.pa_extra');
  });

  it('ignora strings', () => {
    expect(renameRef('input.canal == "input.pa" && input.pa > 1', 'input.pa', 'input.pre')).toBe('input.canal == "input.pa" && input.pre > 1');
  });

  it('não troca outro namespace nem membros', () => {
    expect(renameRef('var.pa + output.pa + x.input.pa', 'input.pa', 'input.pre')).toBe('var.pa + output.pa + x.input.pa');
  });

  it('troca várias ocorrências e funciona em alvos puros', () => {
    expect(renameRef('min(output.taxa, output.taxa * 2)', 'output.taxa', 'output.juros')).toBe('min(output.juros, output.juros * 2)');
    expect(renameRef('output.taxa', 'output.taxa', 'output.juros')).toBe('output.juros');
  });
});
