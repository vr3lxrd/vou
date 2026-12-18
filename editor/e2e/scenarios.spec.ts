import { expect, test } from '@playwright/test';
import { example, expectErrors, fixture, openFile, openProblems, press, ready, save, settled, useFallbackFiles } from './helpers';

test.beforeEach(async ({ page }) => {
  await useFallbackFiles(page);
  await ready(page);
});

async function openComments(page: import('@playwright/test').Page) {
  await openFile(page, 'welcome-open', fixture('policy-comments.yaml'));
  await settled(page);
}

async function fillSim(page: import('@playwright/test').Page, score: string, canal: string) {
  await page.getByTestId('sim-in-score').fill(score);
  await page.getByTestId('sim-in-pa').fill('1000');
  await page.getByTestId(`sim-in-canal-${canal}`).click();
}

test('navegar do painel de validação até a célula com erro', async ({ page }) => {
  await openComments(page);
  await page.getByTestId('node-1').click();
  await page.getByTestId('cell-1-1').dblclick();
  await page.getByTestId('cell-edit').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('x');
  await page.keyboard.press('Escape');
  // cell 0-0 vira inválida também: coluna enum com valor fora de values
  await page.getByTestId('cell-0-0').click();
  await settled(page);
  await expectErrors(page, 'some');
  await expect(page.getByTestId('cell-1-1')).toHaveClass(/cerr/);
  await expect(page.getByTestId('cell-1-1')).toHaveAttribute('title', /.+/);

  // sai do nó e volta pelo painel
  await page.getByTestId('node-0').click();
  await openProblems(page);
  const diag = page.locator('[data-testid^="diag-"][data-path="flow[1].rules[1][1]"]');
  await expect(diag).toBeVisible();
  await diag.click();
  await expect(page.getByTestId('grid')).toBeVisible();
  await expect(page.getByTestId('cell-1-1')).toHaveClass(/sel/);
  await page.screenshot({ path: 'test-results/erro-celula.png', fullPage: true });
});

test('simular com destaque da linha casada e do arredondamento', async ({ page }) => {
  await openComments(page);
  await fillSim(page, '0.9', 'app');
  // simula sozinho quando o input fica completo
  await expect(page.getByTestId('sim-status')).toHaveText('200');
  await expect(page.getByTestId('out-taxa')).toHaveText('0.0900');
  await expect(page.getByTestId('sim-trace')).toContainText('grade');

  await page.getByTestId('node-1').click();
  await expect(page.getByTestId('row-0')).toHaveAttribute('data-hit', 'true');
  await expect(page.getByTestId('row-0')).toContainText('casou');
  await expect(page.getByTestId('step-1')).toHaveText('linha 1');
  await page.screenshot({ path: 'test-results/simulacao.png', fullPage: true });

  // simulação ao vivo: o destaque acompanha o input, sem clicar em Simular
  await page.getByTestId('sim-in-canal-loja').click();
  await expect(page.getByTestId('row-1')).toHaveAttribute('data-hit', 'true');
  await expect(page.getByTestId('row-0')).not.toHaveAttribute('data-hit', 'true');
  await expect(page.getByTestId('out-taxa')).toHaveText('0.1000');

  // e acompanha a política: editar a célula casada muda o resultado
  await page.getByTestId('cell-1-2').dblclick();
  await page.getByTestId('cell-edit').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0.095');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('out-taxa')).toHaveText('0.0950');
  await expect(page.getByTestId('row-1')).toHaveAttribute('data-hit', 'true');
});

test('simulação não roda com input incompleto', async ({ page }) => {
  await openComments(page);
  await expect(page.getByTestId('sim-missing')).toContainText('score, pa, canal');
  await page.getByTestId('sim-in-score').fill('0.9');
  await expect(page.getByTestId('sim-missing')).toContainText('pa, canal');
  await expect(page.getByTestId('sim-status')).toHaveCount(0);
});

test('simulação bloqueada com erros e arredondamento no trace', async ({ page }) => {
  await openComments(page);
  await page.getByTestId('node-2').click();
  await page.getByTestId('expr-output.taxa').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('"alta"');
  await settled(page);
  await fillSim(page, '0.9', 'app');
  await expect(page.getByTestId('simulate')).toBeDisabled();
  await expect(page.getByTestId('sim-blocked')).toBeVisible();
  // volta ao válido com valor que precisa arredondar (scale 4): 0.12345
  await page.getByTestId('expr-output.taxa').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0.12345');
  await settled(page);
  await expect(page.getByTestId('round-change')).toContainText('0.12345 → 0.1235');
});

test('rodar testes e ver o detalhe do reprovado', async ({ page }) => {
  await openComments(page);
  await openFile(page, 'menu-open-tests', fixture('policy-comments.tests.yaml'));
  await expect(page.getByTestId('cases-list')).toBeVisible();
  await page.getByTestId('run-tests').click();
  await expect(page.getByTestId('tests-summary')).toHaveText('2 de 2 passam');

  // quebra um caso: espera taxa 0.5
  await page.getByTestId('case-1').click();
  await page.getByTestId('expect-taxa').fill('0.5');
  await page.getByTestId('run-tests').click();
  await expect(page.getByTestId('tests-summary')).toHaveText('1 de 2 passam');
  await expect(page.getByTestId('case-1')).toHaveClass(/fail/);
  await expect(page.getByTestId('case-failure')).toContainText('0.5');
  await expect(page.getByTestId('case-failure')).toContainText('0.1800');
  await page.screenshot({ path: 'test-results/testes.png', fullPage: true });
});

test('salvar simulação como caso de teste', async ({ page }) => {
  await openComments(page);
  await openFile(page, 'menu-open-tests', fixture('policy-comments.tests.yaml'));
  await fillSim(page, '0.7', 'loja');
  await expect(page.getByTestId('sim-status')).toHaveText('200');
  await page.getByTestId('save-as-case').click();
  // nome duplicado é recusado
  await page.getByTestId('prompt-input').fill('padrão');
  await expect(page.getByTestId('prompt-error')).toBeVisible();
  await page.getByTestId('prompt-input').fill('score alto');
  await page.getByTestId('prompt-ok').click();

  await page.getByTestId('nav-tests').click();
  await expect(page.getByTestId('cases-list')).toContainText('score alto');
  const saved = await save(page, 'menu-save-tests');
  expect(saved.text).toContain('name: score alto');
  expect(saved.text).toMatch(/score: 0\.7/);
  expect(saved.text).toMatch(/taxa: 0\.1800/);
  await page.getByTestId('run-tests').click();
  await expect(page.getByTestId('tests-summary')).toHaveText('3 de 3 passam');
});

test('divergência de versão entre política e testes', async ({ page }) => {
  await openComments(page);
  await openFile(page, 'menu-open-tests', fixture('policy-comments.tests.yaml'));
  await page.getByTestId('nav-contracts').click();
  await page.getByTestId('meta-version').fill('2');
  await page.getByTestId('nav-tests').click();
  await expect(page.getByTestId('tests-mismatch')).toContainText('demo@1');
  await page.getByTestId('tests-sync').click();
  await expect(page.getByTestId('tests-mismatch')).toHaveCount(0);
});

test('confirmação ao descartar alterações', async ({ page }) => {
  await openComments(page);
  await page.getByTestId('nav-contracts').click();
  await page.getByTestId('meta-description').fill('mudei');
  await expect(page.getByTestId('dirty-indicator')).toBeVisible();
  await press(page, 'btn-new');
  await expect(page.getByTestId('dialog-title')).toHaveText('Descartar alterações?');
  await page.getByTestId('dialog-cancel').click();
  await expect(page.getByTestId('meta-description')).toHaveValue('mudei');
});

test('salvar com erros pede confirmação', async ({ page }) => {
  await openComments(page);
  await page.getByTestId('node-2').click();
  await page.getByTestId('expr-output.taxa').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('"x"');
  await settled(page);
  await page.getByTestId('btn-save').click();
  await expect(page.getByTestId('dialog-title')).toHaveText('Salvar com erros?');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('dialog-ok').click()]);
  expect(dl.suggestedFilename()).toBe('policy-comments.yaml');
});

test('renomear input atualiza referências', async ({ page }) => {
  await openComments(page);
  await page.getByTestId('nav-contracts').click();
  const name = page.getByTestId('name-inputs-score');
  await name.fill('pontuacao');
  await name.press('Enter');
  // o Enter confirma: a linha passa a se chamar pontuacao
  await expect(page.getByTestId('name-inputs-pontuacao')).toBeVisible();
  await settled(page);
  await expectErrors(page, 0);
  await page.getByTestId('nav-source').click();
  const src = await page.getByTestId('source-text').innerText();
  expect(src).toContain('when: input.pontuacao > 0.8');
  expect(src).not.toContain('input.score');
  expect(src).toContain('# contratos de entrada');
});

test('reordenar nós por arrastar gera erro de dependência fora de ordem', async ({ page }) => {
  await openComments(page);
  // 'teto' lê output.taxa (que tem default): o erro surge ao mover 'grade' depois de quem a lê? usa estado
  await page.evaluate(() => {
    const s = (window as any).__vou;
    s.policy.setValue(['vars', 'x'], { type: 'decimal' });
    s.policy.insert(['flow'], { id: 'usa_x', type: 'expression', set: { 'output.taxa': 'var.x' } }, 3);
    s.policy.insert(['flow'], { id: 'define_x', type: 'expression', set: { 'var.x': 1 } }, 4);
  });
  await settled(page);
  await expectErrors(page, 'some');
  await openProblems(page);
  await expect(page.locator('[data-code="flow.out_of_order"]').first()).toBeVisible();
  // arrasta define_x para antes de usa_x e o erro some
  const from = page.getByTestId('drag-4');
  const to = page.getByTestId('node-3');
  const fb = (await from.boundingBox())!;
  const tb = (await to.boundingBox())!;
  await page.mouse.move(fb.x + 5, fb.y + 5);
  await page.mouse.down();
  await page.mouse.move(fb.x + 5, fb.y - 10, { steps: 5 });
  await page.mouse.move(tb.x + 20, tb.y + 2, { steps: 10 });
  await page.mouse.up();
  await settled(page);
  await expectErrors(page, 0);
});

test('timeout do motor reinicia o Worker', async ({ page }) => {
  await openComments(page);
  const msg = await page.evaluate(async () => {
    const s = (window as any).__vou;
    s.engine.timeoutMs = 400;
    try {
      await s.engine.hang();
    } catch (e: any) {
      return e.message as string;
    }
    return 'sem erro';
  });
  expect(msg).toContain('cancelada');
  await page.evaluate(() => ((window as any).__vou.engine.timeoutMs = 5000));
  await expect(page.getByTestId('engine-status')).toHaveAttribute('data-status', 'ready');
  // a interface continua responsiva e o check volta a funcionar
  await page.getByTestId('nav-contracts').click();
  await page.getByTestId('meta-description').fill('depois do timeout');
  await settled(page);
  await expectErrors(page, 0);
});

test('abrir arquivo malformado e extensão inválida são recusados', async ({ page }) => {
  await openFile(page, 'welcome-open', fixture('malformado.json'));
  await expect(page.locator('.mat-mdc-snack-bar-container').last()).toContainText('linha');
  await expect(page.getByTestId('welcome-new')).toBeVisible();
  await openFile(page, 'welcome-open', fixture('policy.toml'));
  await expect(page.locator('.mat-mdc-snack-bar-container').last()).toContainText('.yaml');
});

test('tabela de 500 linhas continua responsiva', async ({ page }) => {
  const rows = Array.from({ length: 500 }, (_, i) => `      - ["[${i}, ${i + 1})", ${i}]`).join('\n');
  const yaml = `apiVersion: vou/v1\nkind: Policy\nmetadata: {product: big, version: "1"}\nrounding: half_up\non_unresolved: default\ninputs:\n  x: {type: decimal}\noutputs:\n  y: {type: decimal, default: 0}\nflow:\n  - id: grande\n    type: decision_table\n    hit_policy: unique\n    inputs: [input.x]\n    outputs: [output.y]\n    rules:\n${rows}\n`;
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('welcome-open').click()]);
  await chooser.setFiles({ name: 'big.yaml', mimeType: 'text/yaml', buffer: Buffer.from(yaml) });
  await settled(page);
  await expectErrors(page, 0);
  await expect(page.getByTestId('grid')).toBeVisible();
  // virtual scroll: só uma fração das 500 linhas está no DOM
  expect(await page.locator('[data-testid^="row-"]').count()).toBeLessThan(80);

  const t0 = Date.now();
  await page.getByTestId('grid').evaluate((el) => (el.scrollTop = 250 * 32));
  await expect(page.getByTestId('cell-250-1')).toBeVisible();
  const scrollMs = Date.now() - t0;

  const t1 = Date.now();
  await page.getByTestId('cell-250-1').dblclick();
  await page.getByTestId('cell-edit').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('777');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('cell-250-1')).toContainText('777');
  const editMs = Date.now() - t1;
  console.log(`500 linhas: rolagem ${scrollMs}ms, edição ${editMs}ms`);
  expect(scrollMs).toBeLessThan(2000);
  expect(editMs).toBeLessThan(3000);
});

test('layout em 1024px sem rolagem horizontal; inspector lembrado', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openComments(page);
  await page.getByTestId('node-1').click();
  await expect(page.getByTestId('grid')).toBeVisible();
  await expect(page.getByTestId('inspector')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/layout-1024.png' });

  // fechar o inspector vale para a próxima sessão
  await page.getByTestId('toggle-inspector').click();
  await expect(page.getByTestId('inspector')).toHaveCount(0);
  await ready(page);
  await openComments(page);
  await expect(page.getByTestId('inspector')).toHaveCount(0);
  await page.getByTestId('toggle-inspector').click();
  await expect(page.getByTestId('inspector')).toBeVisible();
});

test('atalhos: ⌘J alterna os problemas e ⌘S salva', async ({ page }) => {
  await openComments(page);
  await expect(page.getByTestId('problems-badge')).toContainText('Sem problemas');
  await expect(page.getByTestId('problems-panel')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+j');
  await expect(page.getByTestId('problems-panel')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+j');
  await expect(page.getByTestId('problems-panel')).toHaveCount(0);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('ControlOrMeta+s')]);
  expect(dl.suggestedFilename()).toBe('policy-comments.yaml');
});

test('testes ao vivo: editar a célula reprova o caso no nó e no badge', async ({ page }) => {
  await openFile(page, 'welcome-open', example('credito-pessoal-yaml/policy.yaml'));
  await settled(page);
  await openFile(page, 'menu-open-tests', example('credito-pessoal-yaml/policy.tests.yaml'));
  await expect(page.getByTestId('tests-badge')).toHaveText('6/6 testes');

  await page.getByTestId('nav-flow').click();
  await page.getByTestId('node-2').click();
  await expect(page.getByTestId('node-cases-count')).toHaveText('6 de 6 passam');
  await expect(page.getByTestId('node-case-prime na loja')).toContainText('linha 2');

  // linha 2 de grade_taxa (rules[1]): 0.10 → 0.095, sem clicar em nada
  await page.getByTestId('cell-1-2').dblclick();
  await page.getByTestId('cell-edit').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0.095');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tests-badge')).toHaveText('5/6 testes');
  const failed = page.getByTestId('node-case-prime na loja');
  await expect(failed).toHaveAttribute('data-passed', 'false');
  await expect(failed).toContainText('esperado 0.10 · obtido 0.0950');
  await page.screenshot({ path: 'test-results/testes-ao-vivo.png' });

  // o badge leva ao primeiro reprovado
  await page.getByTestId('tests-badge').click();
  await expect(page.getByTestId('case-name')).toHaveValue('prime na loja');
  await expect(page.getByTestId('tests-summary')).toHaveText('5 de 6 passam');

  // desfazer volta a 6/6
  await page.getByTestId('nav-flow').click();
  await page.getByTestId('cell-1-2').dblclick();
  await page.getByTestId('cell-edit').locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0.10');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tests-badge')).toHaveText('6/6 testes');
});
