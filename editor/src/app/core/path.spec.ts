import { formatPath, parsePath } from './path';

describe('path', () => {
  it('interpreta caminhos de diagnóstico', () => {
    expect(parsePath('flow[2].rules[4][1]')).toEqual(['flow', 2, 'rules', 4, 1]);
    expect(parsePath('flow[0].then["output.taxa"]')).toEqual(['flow', 0, 'then', 'output.taxa']);
    expect(parsePath('inputs.score.default')).toEqual(['inputs', 'score', 'default']);
    expect(parsePath('rounding')).toEqual(['rounding']);
  });
  it('ida e volta', () => {
    for (const s of ['flow[2].rules[4][1]', 'flow[0].set["var.x"]', 'cases[3].expect.output.taxa']) {
      expect(formatPath(parsePath(s))).toBe(s);
    }
  });
});
