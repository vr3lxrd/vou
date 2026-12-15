## ADDED Requirements

### Requirement: Gatilho por criação ou alteração do release.json
Uma regra do EventBridge SHALL capturar eventos `Object Created` do bucket de releases cuja chave termine em `/release.json` e iniciar uma execução do workflow de release (Step Functions), passando o bucket, a chave e o `versionId` do objeto. Eventos de outros objetos MUST ser ignorados.

#### Scenario: Release nova
- **WHEN** `releases/credito-pessoal/2026.10.2/release.json` é criado
- **THEN** uma execução do workflow de release é iniciada com o bucket, a chave e o `versionId`

#### Scenario: Release.json alterado
- **WHEN** um `release.json` existente é sobrescrito
- **THEN** uma execução é iniciada e segue as regras de imutabilidade de versão

### Requirement: Validação da release
O workflow SHALL ler o `release.json` e conferir que os sha256 da política e dos testes batem com os objetos no bucket. Quando divergirem, a execução MUST falhar com o status `INVALID_RELEASE` registrado no registro de versões.

#### Scenario: Digest divergente
- **WHEN** o `policy_sha256` do `release.json` não bate com o arquivo da política
- **THEN** o workflow falha e registra `INVALID_RELEASE` com a divergência

### Requirement: Imutabilidade de versão e idempotência
Uma combinação `product` + `version` SHALL ser registrada uma única vez. O workflow MUST tratar uma nova execução para uma versão já registrada assim:
- **mesmo `policy_sha256`:** reexecução idempotente. Se a versão já estiver `ACTIVE`, nada é feito. Se tiver falhado, o processamento é retomado.
- **`policy_sha256` diferente:** a execução falha com `VERSION_CONFLICT`, sem build nem deploy.

#### Scenario: Conteúdo diferente com mesma versão
- **WHEN** chega um `release.json` de `credito-pessoal` `2026.10.2` com `policy_sha256` diferente do registrado
- **THEN** o workflow falha com `VERSION_CONFLICT` e nada é implantado

#### Scenario: Evento duplicado
- **WHEN** o mesmo `release.json` gera dois eventos
- **THEN** só uma execução processa a versão e a outra termina sem efeito

### Requirement: Serialização por produto
O workflow SHALL adquirir um lock por produto, via escrita condicional no item `CURRENT` do registro, antes de qualquer deploy, e liberá-lo ao final, com sucesso ou falha. Se o lock estiver ocupado, a execução MUST aguardar e tentar de novo com backoff por até 30 minutos, e depois falhar com `LOCK_TIMEOUT`. Produtos diferentes MUST poder ser processados em paralelo.

#### Scenario: Duas releases do mesmo produto
- **WHEN** duas versões de `credito-pessoal` são publicadas com segundos de diferença
- **THEN** a segunda só começa o deploy depois que a primeira termina

#### Scenario: Produtos diferentes
- **WHEN** `credito-pessoal` e `cartao` são publicados ao mesmo tempo
- **THEN** os dois workflows executam em paralelo

### Requirement: Build no CodeBuild
O workflow SHALL executar um projeto CodeBuild que:
1. baixa a política e os testes pelo `versionId` informado;
2. executa `vou build` e `vou image` (testes no binário e verificação cruzada);
3. publica a imagem no ECR, no repositório `vou/<product>` com a tag `<version>`;
4. retorna ao workflow o digest da imagem, o resumo dos testes e a versão do compilador.

Uma falha de teste ou de build MUST encerrar a execução com o status `BUILD_FAILED` e o link dos logs. Imagens base MUST vir do ECR (pull-through cache), não de registries públicos.

#### Scenario: Build bem-sucedido
- **WHEN** o CodeBuild compila `credito-pessoal` `2026.10.2` e todos os testes passam
- **THEN** a imagem `vou/credito-pessoal:2026.10.2` está no ECR e o workflow recebe o digest `sha256:…`

#### Scenario: Teste reprovado no build
- **WHEN** um caso de teste falha dentro do CodeBuild
- **THEN** nenhuma imagem é publicada, e a versão fica `BUILD_FAILED` com o link dos logs

### Requirement: Notificação de resultado
Ao final de toda execução (sucesso, falha ou rollback), o workflow SHALL publicar um evento num tópico SNS com produto, versão, status final, link da execução e, em caso de falha, o motivo.

#### Scenario: Falha notificada
- **WHEN** uma execução termina em `DEPLOY_FAILED`
- **THEN** uma notificação com o produto, a versão, o status e o motivo é publicada no tópico
