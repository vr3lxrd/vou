# Como as regras são definidas no FICO "DM"

> Pesquisa de contexto para a POC do **vou**, um motor de decisão de precificação que substitui o FICO.
> Data: 2026-10-23.
>
> **Nível de confiança:** a documentação oficial da FICO fica atrás de login (FICO Community/devcloud), então
> boa parte do que segue vem de páginas de produto, tutoriais espelhados e conhecimento consolidado sobre o
> Blaze Advisor. Cada item está marcado como:
> - ✅ **confirmado** em fonte pública,
> - ⚠️ **conhecimento consolidado** que não reconfirmei em fonte pública nesta pesquisa (validar com o time que opera o DM hoje).

---

## 1. Que produto é o "DM"?

"DM" na FICO pode ser mais de um produto. Antes de qualquer coisa, precisamos confirmar qual é o de vocês:

| Nome | O que é | Observação |
|---|---|---|
| **FICO Blaze Advisor** | O BRMS (sistema de gestão de regras de negócio) histórico da FICO, em Java. Roda on-prem. | ✅ É o núcleo de regras de toda a linha da FICO. |
| **FICO Decision Modeler** | O Blaze Advisor na nuvem, dentro da FICO Platform / Decision Management Suite, com autoria web. | ✅ "brings the power of Blaze Advisor to the Cloud". Foi o primeiro produto FICO no AWS Marketplace. |
| **FICO Decision Management Platform / FICO Platform** | Plataforma que hospeda o Decision Modeler, modelos analíticos, simulação etc. | ✅ Suporta modelagem por **DMN** ou por **decision flows**. |

Em qualquer um dos casos, o **modelo mental das regras é o do Blaze Advisor**. O resto deste documento parte dele.

---

## 2. Estrutura de um projeto de regras

```
Projeto de Regras (Rule Project)
│
├── BOM: Business Object Model                ⚠️
│     Modelo de dados de entrada e saída. Importado de classes Java, XSD (XML Schema),
│     .NET, copybooks COBOL ou tabelas de banco. Fica em "dotted notation":
│     applicant.income, offer.rate
│
├── Entidades de decisão ("metaphors")        ✅
│     ├── Ruleset         conjunto de regras if/then
│     ├── Decision Table  tabela de condições × ações
│     ├── Decision Tree   árvore de condições
│     ├── Scorecard       pontuação por faixas, com reason codes
│     ├── Function        lógica procedural em SRL
│     └── Decision Flow   orquestra a ordem de execução das entidades acima
│
├── Templates + Instances                     ⚠️
│     O desenvolvedor cria templates com "value holders" (os buracos editáveis).
│     O negócio edita só as instâncias pelo RMA.
│
└── Rule Service + Entry Points               ⚠️
      Unidade implantável. Expõe uma ou mais funções de entrada
      (ex.: price(applicant) -> offer).
```

### 2.1 Decision Flow: o encadeamento ✅
O decision flow define **a sequência em que as entidades de decisão são executadas**. É um grafo com:
- **tarefas**, que chamam um ruleset, uma tabela, uma árvore, um scorecard ou uma função;
- **nós de decisão/branch**, que desviam o fluxo por uma condição;
- ⚠️ loops e subflows.

Isso corresponde diretamente à ideia de "regras encadeadas" do vou.

### 2.2 Ruleset: modos de execução ⚠️
Um ruleset pode rodar em dois modos. Essa diferença pesa muito para nós:
- **Sequencial:** as regras são avaliadas em ordem, uma vez cada. É determinístico e simples de compilar.
- **Inferência (Rete III):** forward-chaining. Quando uma regra altera um fato, as outras são reavaliadas até estabilizar. É muito mais difícil de replicar e de compilar.

> **Pergunta crítica para o time:** as políticas de precificação atuais usam algum ruleset em modo de inferência?
> Se não usam, o problema fica bem mais simples: o grafo é dirigido e a avaliação é de passada única.

Também existem ⚠️ prioridades de regra e ⚠️ **datas de vigência** (effective dates) por regra. Isso importa para precificação, porque permite trocar uma tabela de taxas a partir de uma data.

### 2.3 SRL: Structured Rule Language ✅
SRL é a linguagem textual por trás de tudo. A sintaxe imita o inglês para que o negócio consiga ler. Pelos exemplos públicos:

```text
// declaração de tipos e variáveis
an Applicant is an object with {
    a income : a real,
    a state  : a string
}
basePrice is a money initially $100.00.

// regra
if applicant.income > 5000 and applicant.state = "SP"
then offer.rate = 0.019
else offer.rate = 0.025.
```

- Operadores: `and`, `or`, `not`, `=`, `<>`, `<`, `>`, `<=`, `>=`, `is`.
- Tipos: integer, real, **money**, date, string, enumerações.
- Duas formas de autoria: **linguagem natural** para o negócio e **dotted notation** para devs. ✅

### 2.4 Scorecards ✅
Os scorecards são nativos desde a versão 5.5 (2004). Cada característica tem faixas (bins), e cada faixa vale pontos. O resultado é a soma dos pontos mais os **reason codes**, ou seja, quais características mais tiraram pontos. Também há suporte a importar **PMML**. ✅

---

## 3. Como as regras ficam armazenadas ⚠️

- O repositório do Blaze Advisor é **XML**, salvo em arquivo ou em banco, com versionamento e check-in/check-out.
  - Ou seja, as políticas atuais **não estão em YAML/JSON**. Se o vou for ler as políticas que já existem, vamos precisar de um **conversor FICO → schema do vou**, ou de um processo de reescrita.
- ✅ Existe referência a open standards como **FSML** (FICO Strategy Markup Language). Vale investigar se as estratégias de vocês podem ser exportadas em FSML. Seria um caminho de migração automática.
- ✅ O Decision Modeler/FICO Platform cita **DMN**. Se as políticas atuais estiverem em DMN, já existe um formato aberto e padronizado.

---

## 4. Como é feito o deploy e a execução

- ✅ O Blaze Advisor é 100% Java. Rule services são implantados em várias plataformas através de um deployment wizard.
- ⚠️ O deploy gera uma configuração de **Rule Server** (arquivo `.server`) que carrega o rule service e expõe os entry points como POJO, EJB ou web service.
- ⚠️ Há o **Blaze Advisor for COBOL**, que **gera código COBOL** a partir das regras. **Isso é um precedente direto da ideia do vou de transformar regras em código compilado.**
- ✅ O **RMA (Rule Maintenance Application)** é uma aplicação web gerada a partir dos templates. Nela, o negócio pesquisa, vê e altera regras, e as alterações são compiladas e publicadas **sem reiniciar o servidor** (hot deploy). Segundo um relato de usuário, gerar o ADB a partir do RMA reduziu o tempo de deploy.
- ✅ A chamada à FICO Platform é feita via REST/JSON (POST com `Content-Type: application/json`).

---

## 5. O que o vou precisa replicar para ser um substituto real

| Capacidade do FICO | Necessária na POC? | Comentário |
|---|---|---|
| Modelo de dados tipado (BOM) | **Sim** | Schema de input e output por produto. |
| Ruleset sequencial | **Sim** | Núcleo do encadeamento. |
| Decision table (com hit policy) | **Sim** | É o formato mais comum para precificação (grades de taxa). |
| Decision tree | Sim | Pode ser açúcar sintático sobre regras. |
| Decision flow | **Sim** | É o "encadeamento". |
| Scorecard + reason codes | Talvez | Depende de a política de pricing usar score interno. |
| Tipo `money` / aritmética decimal | **Sim** | Nunca usar float para preço. |
| Datas de vigência | Talvez | Útil para trocar tabelas com data marcada. |
| Ruleset em inferência (Rete) | **Evitar** | Só se as políticas atuais dependerem disso. |
| Trace (quais regras dispararam) | **Sim** | Auditoria e regulatório. |
| Champion/challenger, simulação | Depois | Mas é o que torna a migração segura. |
| Templates + RMA (autoria do negócio) | Fora da POC | Os arquivos "já existem". |

---

## 6. Perguntas em aberto para o time que opera o DM

1. Qual produto exatamente: Blaze Advisor on-prem ou Decision Modeler (cloud)? Em qual versão?
2. Em que formato as políticas atuais podem ser **exportadas**: XML do repositório, FSML, DMN ou nenhum?
3. Algum ruleset roda em modo **inferência**?
4. Que metáforas as políticas de pricing usam (tabelas, árvores, scorecards, functions SRL)?
5. Como o negócio altera regras hoje (RMA?) e com que frequência?
6. Qual a latência atual (p50/p99) e a volumetria por produto?
7. Qual modo de arredondamento as políticas usam (half-up, half-even, truncamento), com quantas casas por output, e se arredondam em etapas intermediárias?
8. Existe um log histórico de inputs e outputs do DM? (É o insumo para testar paridade em shadow mode.)

---

## Fontes
- [FICO Blaze Advisor Decision Rules Management System (devcloud.fico.com)](https://devcloud.fico.com/en/products/fico-blaze-advisor-decision-rules-management-system)
- [FICO Decision Modeler no AWS Marketplace](https://aws.amazon.com/marketplace/pp/prodview-exhrqcwnf63zi)
- [FICO Decision Modeler e AWS (BIIA)](https://www.biia.com/fico-aims-to-accelerate-businesses-digital-transformation-under-new-strategic-collaboration-agreement-with-aws/)
- [FICO Decision Management Platform: Visualizing Decision Data](https://devcloud.fico.com/en/latest-thinking/video/fico-decision-management-platform-visualizing-decision-data)
- [Blaze Advisor 7.8 Tutorials (Scribd, índice)](https://www.scribd.com/document/862666138/Tutorials-2)
- [Exemplos de SRL (blog 51cto)](https://blog.51cto.com/u_16099225/8987804)
- [The Register: Writing rules (2007)](https://www.theregister.com/2007/02/05/writing_rules/?page=3)
- [InfoWorld: Blaze Advisor 6.5](https://www.infoworld.com/article/2333896/blaze-advisor-6-5-springs-forward-falls-back.html)
- [KDnuggets 2004: Blaze Advisor 5.5 scorecards](https://kdnuggets.com/news/2004/n12/15i.html)
- [Integrating FICO Blaze Advisor with Vertica (PMML)](https://www.vertica.com/kb/Integrating-FICO-Blaze-Advisor-with-Vertica/Content/Partner/Integrating-FICO-Blaze-Advisor-with-Vertica.htm)
- [ITCentralStation: Blaze Advisor benefits (RMA/ADB)](https://www.itcentralstation.com/products/fico-blaze-advisor-benefits)
- [Software AG: Working with Blaze Rules Services](https://documentation.softwareag.com/webmethods/wmsuites/wmsuite10-1/C_DevOps/devOps_compendium/esb.vcs.blaze.html)
- [TDWI: Upside briefing FICO (DMN)](https://tdwi.org/articles/2016/05/31/upside-briefing-fico.aspx)
- [OutSystems FICO Platform Connector (REST/JSON)](https://www.outsystems.com/forge/component-documentation/21282/fico-platform-connector-o11)
