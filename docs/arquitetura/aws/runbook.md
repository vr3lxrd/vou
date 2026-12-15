# Runbook operacional

Os comandos usam a AWS CLI v2. Substitua `<p>` pelo produto e `<amb>` pelo ambiente. As operações de escrita exigem a role indicada.

## Ver a versão ativa de um produto

Role: `vou-readonly`.

```bash
aws dynamodb get-item --table-name vou-policy-registry \
  --key '{"PK":{"S":"PRODUCT#<p>"},"SK":{"S":"CURRENT"}}' \
  --projection-expression "current_version, previous_version, rollback_requested, lock_owner, lock_expires_at, updated_at"
```

Para conferir o que **de fato** está servindo, consulte o próprio serviço:

```bash
curl -s https://<p>.vou.<domínio-interno>/policy | jq '{product, version, digest}'
```

O `digest` (sem `sha256:`) deve ser igual ao `policy_sha256` do item `VERSION#<current_version>`. Se divergir, abra um incidente: o registro e a produção estão inconsistentes.

## Ver o histórico e a auditoria

```bash
# versões
aws dynamodb query --table-name vou-policy-registry \
  --key-condition-expression "PK = :pk AND begins_with(SK, :v)" \
  --expression-attribute-values '{":pk":{"S":"PRODUCT#<p>"},":v":{"S":"VERSION#"}}' \
  --projection-expression "SK, #s, active_at, pr_url, author" --expression-attribute-names '{"#s":"status"}'

# linha do tempo
aws dynamodb query --table-name vou-policy-registry \
  --key-condition-expression "PK = :pk AND begins_with(SK, :e)" \
  --expression-attribute-values '{":pk":{"S":"PRODUCT#<p>"},":e":{"S":"EVENT#"}}'
```

Para auditoria formal, a fonte oficial é o bucket `vou-audit-<amb>` (Object Lock).

## Acionar o rollback para a versão anterior

Role: `vou-rollback-operator` (com MFA).

**Antes de acionar:**
1. Se o problema começou **durante o bake time** (até cerca de 15 minutos depois do deploy), o rollback automático por alarme provavelmente já está agindo. Confira a execução do `vou-release` e os alarmes antes de usar a flag.
2. Confirme que `previous_version` existe e é a versão desejada (seção anterior).
3. Confirme que não há deploy em andamento (`lock_owner` vazio ou `lock_expires_at` no passado). Com deploy em andamento, o rollback será **rejeitado**.

**Acionar:**

```bash
aws dynamodb update-item --table-name vou-policy-registry \
  --key '{"PK":{"S":"PRODUCT#<p>"},"SK":{"S":"CURRENT"}}' \
  --update-expression "SET rollback_requested = :t, rollback_reason = :r, rollback_requested_by = :u" \
  --expression-attribute-values '{":t":{"BOOL":true},":r":{"S":"<motivo + link do incidente>"},":u":{"S":"<seu e-mail>"}}'
```

**Acompanhar:**
- Uma execução de `vou-rollback` começa em segundos (`aws stepfunctions list-executions --state-machine-arn <arn vou-rollback>`).
- O tempo esperado é de 3 a 5 minutos (subir tasks + hook) mais o bake time configurado para rollback.
- Ao final:
  - **SNS `ROLLBACK_COMPLETED`:** o `CURRENT` mostra a versão anterior e `rollback_requested=false`;
  - **SNS `ROLLBACK_REJECTED`:** o motivo está no evento (`no_previous`, `image_missing`, `deployment_in_progress`) e a flag já foi zerada;
  - **SNS `ROLLBACK_FAILED`:** o ECS manteve a versão atual. Investigue o hook e os alarmes na execução.

**Rollback de novo:** cada acionamento volta mais um passo na ordem de ativação, pulando versões `ROLLED_BACK`.

## Realinhar o GitHub após um rollback

Depois de um rollback, a `main` do `vou-policies` ainda contém a versão revertida (alerta `DRIFT_DETECTED`). **Enquanto isso não for corrigido, o próximo merge do produto vai partir de uma base que não está em produção.**

1. Abra um PR no `vou-policies` que restaure o conteúdo da versão ativa (`git revert` do commit da versão revertida, ou checkout dos arquivos do commit da versão ativa), **com `metadata.version` nova** (ex.: `2026.10.3`), porque versões são imutáveis.
2. O PR passa pelos checks normais. Após o merge, o fluxo de release implanta a `2026.10.3`, cujo conteúdo é igual ao da versão ativa.
3. Confirme no registro que `2026.10.3` está `ACTIVE`, e registre o fechamento do drift no incidente.

Alternativa: se a correção da versão revertida já estiver pronta, um PR com a correção e uma versão nova também resolve o drift.

## Liberar um lock órfão

Sintoma: alarme `vou-execution-stuck`, ou releases do produto terminando em `LOCK_TIMEOUT`.

1. Identifique o dono: `lock_owner` no item `CURRENT` é o ARN da execução.
2. Veja o estado dela (`aws stepfunctions describe-execution --execution-arn <lock_owner>`).
   - **`RUNNING`:** não mexa. Investigue onde ela está parada (geralmente aguardando o deploy do ECS) e, se necessário, pare a execução (`stop-execution`) **depois** de confirmar o estado do serviço ECS.
   - **`FAILED`, `ABORTED` ou `TIMED_OUT`:** o lock expira sozinho em até 45 minutos (`lock_expires_at`). Para liberar antes, uma role de administração executa:

```bash
aws dynamodb update-item --table-name vou-policy-registry \
  --key '{"PK":{"S":"PRODUCT#<p>"},"SK":{"S":"CURRENT"}}' \
  --update-expression "REMOVE lock_owner, lock_expires_at" \
  --condition-expression "lock_owner = :o" \
  --expression-attribute-values '{":o":{"S":"<lock_owner>"}}'
```

3. Reprocesse a release que falhou regravando o mesmo `release.json` (a reexecução é idempotente) ou pelo re-run do workflow de publish no GitHub.

## Release falhou (`BUILD_FAILED` / `DEPLOY_FAILED`)

| Status | Onde olhar | Ação típica |
|---|---|---|
| `BUILD_FAILED`, `failure_reason=tests` | Logs do CodeBuild (link no `VERSION#`) | Corrigir a política ou os testes num PR com **versão nova** |
| `BUILD_FAILED`, `failure_reason=compiler_divergence` | Logs do CodeBuild | Bug do vou: abrir issue no repositório do vou. A política não é a culpada. |
| `DEPLOY_FAILED`, `failure_reason=hook` | Logs da Lambda `vou-bg-hook` | Se for teste: comportamento no ambiente real diverge do build (investigar). Se for digest: imagem errada na task definition. |
| `DEPLOY_FAILED`, `failure_reason=alarm:<nome>` | Dashboard do produto no horário do bake | Latência ou erros da nova versão: corrigir num PR com versão nova |

O tráfego de produção permanece na versão anterior em todos esses casos.
