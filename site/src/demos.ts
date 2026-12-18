// Metadados das demos do stageshow. Os componentes (React + kit) só são
// carregados no navegador, sob demanda (import dinâmico em entry-client.ts).
export type DemoId = 'editor-v2' | 'compilador' | 'release-aws'

export interface DemoMeta {
  label: string
  description: string
  wide: { width: number; height: number }
  compact: { width: number; height: number }
}

export const DEMOS: Record<DemoId, DemoMeta> = {
  'editor-v2': {
    label: 'Demonstração animada do editor de políticas do vou',
    description:
      'O editor mostra a decision table grade_taxa com três linhas e o inspector de simulação ao lado. O canal da simulação muda de app para loja e a linha casada desce para a linha 2. A taxa dessa linha é editada de 0.10 para 0.095: o resultado da simulação muda na hora, e o status de testes passa de 6/6 para 5/6, com o caso "prime na loja" reprovado mostrando o esperado e o obtido. A edição é desfeita e tudo volta a passar.',
    wide: { width: 1080, height: 548 },
    compact: { width: 358, height: 336 },
  },
  compilador: {
    label: 'Demonstração animada do ciclo do compilador vou no terminal',
    description:
      'Ao lado do policy.yaml, um terminal roda vou check, que valida a política (credito-pessoal@2026.10.1, 6 nós); vou test, que passa os 6 casos no binário e no interpretador; e vou image, que publica o binário e cria a imagem vou-credito-pessoal:2026.10.1. Por fim, um cartão mostra o serviço respondendo POST /decide com status 200: taxa 0.1000, iof 38.00, aprovado true, em 0,7 ms.',
    wide: { width: 1080, height: 520 },
    compact: { width: 358, height: 300 },
  },
  'release-aws': {
    label: 'Demonstração animada do release de uma política na AWS',
    description:
      'Um merge em vou-policies publica o release.json de credito-pessoal 2026.11.0 e dispara a máquina vou-release. As etapas concluem uma a uma: validar o release.json, vou test (6 passed, 0 failed), vou image para o ECR, deploy do green no ECS Fargate, testes no green pela porta 8443 (6/6), bake de 15 minutos com alarmes ok e promoção. No registro vou-policy-registry, o tráfego passa de blue para green e o CURRENT vira de 2026.10.1 para 2026.11.0.',
    wide: { width: 1080, height: 520 },
    compact: { width: 358, height: 566 },
  },
}
