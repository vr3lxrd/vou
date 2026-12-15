# Contratos: bucket de releases e `release.json`

## Layout do bucket `vou-releases-<ambiente>`

```
releases/
  credito-pessoal/
    2026.10.1/
      policy.yaml
      policy.tests.yaml
      release.json        ← gravado por último; único gatilho
    2026.10.2/
      policy.yaml
      policy.tests.yaml
      release.json
  cartao/
    1.0.0/
      policy.json
      policy.tests.json
      release.json
```

Regras:
- O prefixo é sempre `releases/<product>/<version>/`. `product` e `version` vêm da política (`metadata.product`, `metadata.version`).
- Os nomes dos arquivos são fixos (`policy.<ext>` e `policy.tests.<ext>`), independentemente do nome no repositório.
- **Ordem de gravação:** primeiro a política e os testes, depois o `release.json`. Se o publish falhar no meio, nada é disparado.
- O versionamento do S3 está ligado. O workflow lê os arquivos pelo `versionId` vigente no momento da validação, o que impede que uma sobrescrita posterior troque o conteúdo durante o build.

## `release.json`

Schema: [release.schema.json](release.schema.json).

```json
{
  "schema_version": "1",
  "product": "credito-pessoal",
  "version": "2026.10.2",
  "policy_file": "policy.yaml",
  "tests_file": "policy.tests.yaml",
  "policy_sha256": "9f2c1e…(64 hex)",
  "tests_sha256": "41ab07…(64 hex)",
  "git_commit": "3b7d…(40 hex)",
  "git_ref": "refs/heads/main",
  "pr_url": "https://github.com/<org>/vou-policies/pull/142",
  "author": "<login-de-quem-mergeou>",
  "approvers": ["<login-revisor-1>"],
  "published_at": "2026-11-03T14:00:02Z",
  "publisher_run_url": "https://github.com/<org>/vou-policies/actions/runs/123456789",
  "vou_cli_version": "0.1.0"
}
```

| Campo | Uso |
|---|---|
| `policy_sha256` / `tests_sha256` | O workflow recalcula e compara (`INVALID_RELEASE` se divergir). O `policy_sha256` é igual ao `digest` que o binário reporta em `GET /policy` (sem o prefixo `sha256:`). |
| `git_commit`, `pr_url`, `author`, `approvers`, `publisher_run_url` | Copiados para o item `VERSION#` do registro. Ligam a versão ativa ao GitHub. |
| `product` + `version` | Chave de imutabilidade: o mesmo par com outro `policy_sha256` gera `VERSION_CONFLICT`. |

## Workflow de publish (referência para o GitHub Actions)

Passos por produto alterado no merge:

1. Assumir a role `vou-policy-publisher` via OIDC (`aws-actions/configure-aws-credentials`).
2. Ler `metadata.product` e `metadata.version` da política.
3. Calcular o sha256 dos dois arquivos.
4. Executar `aws s3 cp` da política e dos testes para `releases/<product>/<version>/`.
5. Gerar o `release.json` e executar `aws s3 cp` dele por último.

A checagem do PR (versão alterada e prefixo inexistente no bucket) usa uma role somente leitura separada (`vou-policy-pr-reader`, com `s3:ListBucket` em `releases/`). Ver [iam.md](iam.md).
