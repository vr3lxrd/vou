# ADR 0003: Build e imagem no CodeBuild, não no GitHub Actions

- **Status:** proposto
- **Data:** 2026-10-23
- **Change:** `vou-aws-architecture` (design D4)

## Contexto
O GitHub Actions conseguiria rodar `vou build` + `vou image` e publicar no ECR direto. O requisito, porém, define o S3 como fronteira e gatilho, e o vou é um componente de decisão financeira com exigência de auditoria.

## Decisão
O GitHub **só valida** (`vou test` no PR) e **publica no S3**. O build da imagem, o push no ECR e o deploy acontecem no CodeBuild, orquestrados pelo Step Functions dentro da conta do ambiente.

## Alternativas
| Alternativa | Por que não |
|---|---|
| Build + push no GitHub Actions, AWS só faz deploy | O GitHub ganharia permissão de escrita no ECR, e a imagem seria produzida fora da conta (cadeia de suprimentos maior) |
| Build no GitHub Actions e deploy também | Contraria o requisito de gatilho por S3 e concentra no GitHub permissões de ECS |

## Consequências
- ➕ A role do GitHub (OIDC) só tem `s3:PutObject` em `releases/*`. O comprometimento do repositório ou de um runner não permite trocar imagens nem serviços diretamente.
- ➕ Build, logs e imagem ficam dentro da conta, com CloudTrail.
- ➕ Defesa em profundidade: os testes rodam no PR, de novo no CodeBuild e no green (hook).
- ➖ Os testes rodam duas vezes antes do deploy (PR e CodeBuild). O custo é pequeno: segundos por release.
- ➖ O CodeBuild precisa de modo privilegiado (Docker) e da toolchain Go na versão do compilador (adaptação A11).
