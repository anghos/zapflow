# Manual de desenvolvimento do Orvila CRM

Referência para instalar, entender, testar e evoluir o Orvila CRM. A leitura se baseia no código do commit `ed0b28a`, no README e na documentação técnica do repositório. A última validação local dessa base usou Windows, Node.js 24 e `npm test`, com 47 de 47 arquivos aprovados. A análise das integrações externas se baseia no código e nos testes simulados. O funcionamento de uma conta real depende do provedor e das credenciais cadastradas.

## 1. Comece pelo ambiente local

Use Node.js **22.13 ou superior**, npm e Git. A CI declarada no repositório usa Node 22 e 24. Em Windows, confirme que `node` e `npm` estão no `PATH`. Algumas instalações trazem apenas o executável do Node.

```powershell
node --version
npm --version
npm ci
npm run build
$env:HOST = '127.0.0.1'
npm start
```

Abra `http://127.0.0.1:4180`. No primeiro acesso, crie a conta de administrador e preencha o perfil da empresa. Você pode adiar as conexões externas. O instalador [instalar.ps1](../instalar.ps1) verifica a versão do Node, instala dependências e gera a interface. Para macOS ou Linux, use [instalar.sh](../instalar.sh).

Para alterar a interface com atualização automática, mantenha `npm start` em um terminal e rode `npm run dev` em outro. Abra `http://127.0.0.1:5175`. O Vite encaminha `/api` e `/mcp` ao backend. `VITE_API_PORT` troca a porta de destino. Para testar o SDK de rastreamento ou os links públicos, use diretamente o endereço do backend, pois o proxy padrão do Vite só encaminha esses dois prefixos. [Configuração do Vite](../vite.config.ts)

| Variável | Uso |
| --- | --- |
| `HOST`, `PORT` | Endereço e porta do Express. O padrão é `0.0.0.0:4180`. Para desenvolvimento local, prefira `127.0.0.1`. |
| `APP_URL`, `TRUST_PROXY` | URL da aplicação e configuração dos proxies confiáveis. Em produção, confira se correspondem à topologia real. |
| `VITE_API_PORT` | Porta do backend para o proxy de desenvolvimento. |
| `NODE_ENV=test`, `ORVILA_TEST_MEMORY=1` | Em conjunto, selecionam SQLite em memória. Use ambas ao chamar um teste isolado. |
| `TRACKING_PUBLIC_PORT`, `TRACKING_PUBLIC_HOST` | Servidor opcional separado para o SDK, o coletor e os redirecionamentos públicos. A interface padrão desse servidor é `127.0.0.1`. |
| `TRACKING_EVENT_SECRET` | Segredo opcional para validar eventos enviados por integração servidor a servidor, conforme a rota de coleta. |
| `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_REDIRECT_URI` | Alternativas às configurações salvas para o OAuth do Google Calendar. |

**Dependências opcionais de recursos.** O motor de documentos chama `python3`. A importação de relatórios em PDF usa `pdftotext`, com alternativa Swift no macOS. Em Windows, confira se esses comandos estão acessíveis antes de testar os respectivos fluxos. O Dockerfile inclui Python e Poppler. [Motor de documentos](../server/doc-templates.mjs), [importador](../server/tracking-importer.mjs), [Dockerfile](../Dockerfile)

**Se algo falhar na instalação.** `npm ci` segue o lockfile, que inclui uma dependência Git do Baileys com URL SSH. Se o erro citar acesso ao GitHub por SSH, verifique a conectividade e as credenciais do ambiente. Na validação deste Windows, o Node disponível veio sem npm e a URL dessa dependência foi resolvida via HTTPS em configuração temporária do processo. [Lockfile](../package-lock.json)

## 2. Arquitetura e pontos de entrada

```mermaid
flowchart LR
  Painel["Painel React e Vite"] --> API["API Express"]
  Cliente["Cliente de integração"] --> Integracao["API v1 e MCP"]
  Integracao --> Dominio["Serviços de domínio"]
  API --> Dominio
  Entrada["WhatsApp e coleta de eventos"] --> Dominio
  Dominio --> SQLite["SQLite local"]
  Dominio --> Arquivos["Arquivos locais"]
  Dominio --> Provedores["Provedores configurados"]
```

| Camada | Ponto de entrada | Responsabilidade |
| --- | --- | --- |
| Interface | [src/main.tsx](../src/main.tsx), [src/App.tsx](../src/App.tsx) | Inicialização, sessão, navegação, bootstrap e carregamento sob demanda das telas pesadas. A interface consome JSON via `fetch`. |
| Componentes | [src/components](../src/components), [src/types.ts](../src/types.ts), [src/styles.css](../src/styles.css) | Telas e formulários por domínio, contratos TypeScript da interface e estilos compartilhados. O [guia de design](../DESIGN.md) descreve a linguagem visual. |
| Sincronização da interface | [src/lib/liveSync.ts](../src/lib/liveSync.ts), [src/App.tsx](../src/App.tsx) | Eventos em memória entre componentes da mesma instância da interface. O Inbox também consulta o backend periodicamente para trazer mudanças externas. |
| Backend | [server/index.mjs](../server/index.mjs) | Inicializa Express, registra middleware, rotas e webhooks, e serve o build de produção de `dist/`. |
| Persistência | [server/db.mjs](../server/db.mjs) | Abre uma conexão síncrona `node:sqlite`, habilita WAL e chaves estrangeiras e cria o esquema inicial. Módulos de domínio complementam o esquema. |
| Domínio | [server](../server) | Regras comerciais, financeiro, estoque, Agenda, documentos, integrações e métricas. As rotas V3 de catálogo, financeiro e rastreamento têm arquivos próprios. |
| Inteligência | [server/consult.mjs](../server/consult.mjs), [server/intel](../server/intel), [server/ai.mjs](../server/ai.mjs) | Consulta, ferramentas operacionais, contexto, busca, memória, grafo e chamadas a modelos. |

## 3. Mapa funcional

| Área | O que dá para fazer | Onde alterar |
| --- | --- | --- |
| Dashboard | Acompanhar caixa, vendas, funil, contatos e operação pelos indicadores consolidados. | [App.tsx](../src/App.tsx), [BentoWidgets.tsx](../src/components/BentoWidgets.tsx), [metrics-unified.mjs](../server/metrics-unified.mjs) |
| Conversas | Receber e responder mensagens, trocar áudio e imagem conforme o canal, ver status de envio, cobrar Pix, preparar follow-up e assumir ou devolver o atendimento à IA. | [WhatsAppChat.tsx](../src/components/WhatsAppChat.tsx), [AutoReplyPanel.tsx](../src/components/AutoReplyPanel.tsx), [inbound.mjs](../server/inbound.mjs), [whatsapp-dispatcher.mjs](../server/whatsapp-dispatcher.mjs) |
| Clientes e ficha 360° | Manter carteira, pesquisar contatos e consultar origem, histórico, mensagens, pedidos, propostas e reuniões. | [CustomersModule.tsx](../src/components/CustomersModule.tsx), [CustomerSheet360.tsx](../src/components/CustomerSheet360.tsx), [crm360.mjs](../server/intel/crm360.mjs) |
| Funil e pedidos | Configurar etapas, reordenar cartões, acompanhar histórico comercial e operacional e administrar pedidos e suas transições. | [KanbanModule.tsx](../src/components/KanbanModule.tsx), [kanban.mjs](../server/kanban.mjs), [rotas de pedidos](../server/index.mjs) |
| Catálogo e estoque | Manter categorias, físicos, serviços, digitais, insumos, compostos e kits. Gerir variações, fornecedores, unidades, capacidade, custo, movimentos, disponibilidade, compras e reposição. | [CatalogModule.tsx](../src/components/CatalogModule.tsx), [catalog-routes-v3.mjs](../server/catalog-routes-v3.mjs), [catalog-v3.mjs](../server/catalog-v3.mjs) |
| Financeiro e Pix | Gerir contas, categorias, centros de custo, projetos, contratos, a pagar e receber, pagamentos, estornos, transferências, Pix, importações, conciliação, projeções e consumo de IA. | [FinanceModule.tsx](../src/components/FinanceModule.tsx), [finance-routes-v3.mjs](../server/finance-routes-v3.mjs), [finance-v3.mjs](../server/finance-v3.mjs), [pix.mjs](../server/pix.mjs) |
| Agenda | Gerir compromissos, disponibilidade, conflitos, histórico, cancelamento e reagendamento. Com OAuth, selecionar calendário, sincronizar eventos e criar links do Google Meet quando disponíveis. | [AgendaModule.tsx](../src/components/AgendaModule.tsx), [GoogleCalendarConnectionPanel.tsx](../src/components/GoogleCalendarConnectionPanel.tsx), [google-calendar.mjs](../server/google-calendar.mjs) |
| Propostas e documentos | Criar propostas, contratos e avisos manualmente ou com IA. Editar A4, importar modelos, exportar PDF e enviar pelo WhatsApp quando conectado. | [ProposalsModule.tsx](../src/components/ProposalsModule.tsx), [ProposalA4Editor.tsx](../src/components/ProposalA4Editor.tsx), [doc-templates.mjs](../server/doc-templates.mjs), [doc_engine.py](../server/doc_engine.py) |
| Rastreamento | Trabalhar com links e redirecionamentos, UTM, eventos de site, campanhas, touchpoints, atribuição, importação de relatórios, conciliação e fila de conversões. | [TrackingModule.tsx](../src/components/TrackingModule.tsx), [tracking.mjs](../server/tracking.mjs), [tracking-routes-v3.mjs](../server/tracking-routes-v3.mjs), [tracking-v3.mjs](../server/tracking-v3.mjs) |
| Consulta | Fazer perguntas sobre o CRM e a operação, comparar períodos e agentes, seguir a jornada do contato, pesquisar conhecimento e APIs públicas, consultar o mapa de relações e revisar ações sugeridas. | [ConsultChat.tsx](../src/components/ConsultChat.tsx), [ConsultMindMap.tsx](../src/components/ConsultMindMap.tsx), [consult.mjs](../server/consult.mjs), [intel](../server/intel) |
| Agentes, skills e nichos | Configurar agentes de WhatsApp, prompts e skills, importar skills do GitHub e aplicar playbooks por nicho. Há ferramentas específicas para DataJud, diagnóstico de site e cálculo nutricional. | [App.tsx](../src/App.tsx), [agent-skills.mjs](../server/agent-skills.mjs), [agent-update.mjs](../server/agent-update.mjs), [niche-playbooks.mjs](../server/niche-playbooks.mjs), [packs.mjs](../server/packs.mjs) |
| Sala de Operações | Ajustar perfil e linguagem da empresa e acompanhar agentes e salas da operação. | [OperationsRoom.tsx](../src/components/OperationsRoom.tsx), [rotas de perfil da empresa](../server/index.mjs) |
| Fluxograma | Desenhar e salvar nós e conexões em React Flow. O backend persiste o diagrama. Para automatizar eventos hoje, use os fluxos implementados no Inbox, na Agenda e no Catálogo. | [WorkflowCanvas.tsx](../src/components/WorkflowCanvas.tsx), [rota de workflow](../server/index.mjs), [db.mjs](../server/db.mjs) |
| Conexões e administração | Fazer onboarding, configurar provedores, testar e ativar conexões, gerenciar chaves de API, token MCP, operadores, perfil, guardrails e preferências de tema. | [ConnectionsHub.tsx](../src/components/ConnectionsHub.tsx), [OnboardingWizard.tsx](../src/components/OnboardingWizard.tsx), [AuthGate.tsx](../src/components/AuthGate.tsx), [garimpo-system.mjs](../server/garimpo-system.mjs) |

## 4. Fluxos que atravessam módulos

### Mensagem, contexto e resposta

1. O QR do Baileys ou o webhook converte a mensagem em entrada do CRM. O tratamento de mídia depende do canal. O recebimento por Baileys pode salvar foto, documento e áudio e, quando configurado, solicitar transcrição.
2. `handleInboundMessage` procura o contato, registra a mensagem e evita duplicação pelo ID do provedor, quando disponível. O painel usa essa conversa como parte da ficha do cliente.
3. Em contatos com automação ativa, a prioridade das regras é palavra-chave, fora do expediente, boas-vindas e então IA. A supervisão humana pode pausar e retomar as automações. A IA agrupa mensagens próximas antes de responder, e o resultado de envio é registrado.
4. Follow-up em modo rascunho devolve texto para revisão. Envio e rascunho têm rotas próprias. Para testar entrega real, use número e ambiente de homologação autorizados. [Entrada](../server/inbound.mjs), [Baileys](../server/baileys.mjs), [webhook e envio](../server/whatsapp-dispatcher.mjs), [agente](../server/ai.mjs)

### Venda, estoque e caixa

1. Contato e pedido têm esteiras próprias. Criar um pedido pode fechar a negociação vinculada, registrar histórico operacional e sincronizar o título a receber.
2. O catálogo aplica reserva, baixa ou devolução de estoque conforme a transição. Compostos usam unidades compatíveis e registram um snapshot de custo e composição do pedido. Ao alterar quantidade ou reabrir um pedido, confira reserva, baixa e snapshot.
3. Registro comercial, faturamento, saldo a receber e caixa recebido são grandezas distintas. O caixa muda com pagamentos, estornos e despesas conforme as regras financeiras. Use as fontes consolidadas para exibir indicadores novos.
4. Uma cobrança Pix gera payload e identificador de transação. O fluxo de confirmação do Financeiro possui registro manual auditável. Para uma futura integração bancária, mantenha criação, confirmação e conciliação como transições explícitas. [Pedidos](../server/index.mjs), [Kanban](../server/kanban.mjs), [estoque](../server/catalog-v3.mjs), [financeiro](../server/finance-v3.mjs), [rotas financeiras](../server/finance-routes-v3.mjs)

### Agenda, origem e inteligência operacional

- **Agenda.** Uma reunião pode existir localmente. No fluxo integrado, o calendário selecionado fornece disponibilidade, vínculo com o evento remoto e, quando permitido, um link do Meet. Alterações têm histórico e podem ser sincronizadas. Lógica de horários e conversão de fuso fica no backend. [Agenda](../server/google-calendar.mjs), [funções de data](../server/db.mjs)
- **Origem.** Links e eventos registram interações. Campanhas, identificadores e touchpoints ligam os eventos a contatos e conversões. Preserve fonte, moeda, período e modelo de atribuição ao cruzar dados. A importação de anúncios tem prévia, confirmação e reversão. [Rastreamento](../server/tracking-v3.mjs), [importação](../server/tracking-importer.mjs)
- **Consulta.** A pergunta é enriquecida com contexto de sessão e dados do CRM. A orquestração decide quais ferramentas, memória e evidências usar. O modo assistido pode chamar um modelo configurado. Ações sugeridas que escrevem dados entram no fluxo de revisão quando previsto. Preserve os vínculos com as evidências ao adicionar novas análises. [Orquestração](../server/intel/orchestrator.mjs), [reasoner](../server/intel/reasoner.mjs), [ferramentas](../server/intel/tool-registry.mjs), [Consulta Operacional](CONSULTA-OPERACIONAL.md)

## 5. Integrações e contratos

| Superfície | Contrato e recursos | Limites e referências |
| --- | --- | --- |
| Painel | Sessão por cookie. `/api/bootstrap` carrega o contexto inicial. Famílias dedicadas incluem `/api/contacts`, `/api/kanban`, `/api/orders`, `/api/proposals`, `/api/doc-templates`, `/api/documents`, `/api/agents`, `/api/agent-skills`, `/api/consult`, `/api/system`, `/api/meetings` e `/api/metrics/unified`. | Localize o método, corpo e tratamento de erros no [registro de rotas](../server/index.mjs). [Sessões e autenticação](../server/auth-security.mjs) |
| Domínios V3 | `/api/catalog/v3` para estoque e compras, `/api/finance/v3` para lançamentos e conciliação, `/api/tracking/v3` para campanhas e atribuição. | [Catálogo](../server/catalog-routes-v3.mjs), [Financeiro](../server/finance-routes-v3.mjs), [Rastreamento](../server/tracking-routes-v3.mjs) |
| API externa versionada | Chave de integração para consulta de contatos, propostas, produtos, reuniões, pedidos e agentes. O servidor publica um índice em `/api/v1` e a especificação em `/api/v1/openapi.json`. | Para adicionar acesso externo, atualize a especificação e o escopo com a rota. [Implementação](../server/garimpo-system.mjs) |
| MCP | JSON-RPC em `POST /mcp`, com token próprio. Lista contatos, dossiês e produtos, envia WhatsApp via Baileys, move o funil, cria proposta, consulta e agenda horários e expõe ferramentas de nicho. | As ferramentas podem produzir efeitos reais. Use credenciais próprias por ambiente. [Lista e schemas](../server/mcp.mjs) |
| WhatsApp | QR via Baileys, API oficial da Meta e recepção de payloads de Evolution, Z-API, UAZAPI e WAHA pelo webhook. A Meta usa assinatura e os gateways compatíveis usam token. | Suporte a recepção, envio e mídia varia por caminho. Confira o despachante antes de anunciar paridade entre provedores. [Baileys](../server/baileys.mjs), [despachante](../server/whatsapp-dispatcher.mjs) |
| IA e voz | Chave própria para provedores como OpenAI, Anthropic, Gemini, Grok e DeepSeek, além de endpoints compatíveis com OpenAI, como Ollama. Voz inclui síntese, gravação/reprodução e transcrição quando configurada. | Modelos, formatos e telemetria variam. A transcrição e a síntese têm configurações e implementações distintas. [IA](../server/ai.mjs), [voz](../server/voice.mjs), [transcrição](../server/transcribe.mjs), [telemetria](../server/ai-metering.mjs) |
| Calendário | Google Calendar por OAuth, com disponibilidade, criação, alteração, histórico e sincronização. | Uma reunião local funciona sem calendário vinculado. Teste criação de Meet com a conta autorizada. [Integração](../server/google-calendar.mjs) |
| Eventos e mídia paga | `/r/:slug`, `/t/sdk.js` e `/t/collect`, com sites e campanhas configurados. Importação CSV, XLSX e PDF. Google Ads tem o caminho mais amplo de importação e conversões. Meta Ads tem conexão e importação de campanhas. | TikTok Ads e Microsoft Advertising exibem requisitos e caminho de importação por arquivo. GA4 pode ser configurado. Confira as capacidades do adaptador antes de oferecer sincronização. [Adaptadores](../server/tracking-adapters.mjs), [importador](../server/tracking-importer.mjs) |
| APIs públicas e ferramentas personalizadas | A biblioteca de APIs permite descobrir serviços e conectar ferramentas. A Consulta usa operações e validações de respostas declaradas pelo catálogo. | Disponibilidade, credenciais e formato dependem de cada serviço. [Catálogo em código](../server/api-catalog.mjs), [runtime de ferramentas](../server/intel/catalog-runtime.mjs), [inventário histórico](audit/02-INVENTARIO-APIS.md) |

O núcleo técnico para status inicial é `GET /api/health` e `GET /api/auth/status`. As rotas de painel, a API versionada, o MCP e as entradas externas têm mecanismos de autenticação próprios. Preserve essa divisão ao criar uma rota. [Middleware](../server/auth-security.mjs), [registro no Express](../server/index.mjs)

## 6. Banco, arquivos e execução em produção

| Conjunto | Entidades e arquivos | Cuidados ao alterar |
| --- | --- | --- |
| CRM | `contacts`, `messages`, `agents`, `proposals`, `meetings`, `orders`, `workflows` e configurações. | Preserve IDs e vínculos usados por histórico, Consulta, Kanban, A4 e relatórios. Mudanças em JSON persistido devem ler formatos anteriores. |
| Comercial e estoque | Produtos, variações, componentes, fornecedores, movimentos, snapshots e ordens de compra. | Use o ciclo de estoque compartilhado e preserve histórico e custos registrados. |
| Financeiro | `fin_accounts`, `fin_entries`, pagamentos, contratos, cobranças, importações e log de auditoria. | Mantenha o cálculo financeiro em centavos nos lançamentos V3 e as regras de pagamento parcial, cancelamento e estorno. |
| Rastreamento | Campanhas, métricas, eventos, sites, touchpoints, importações, filas de reconciliação e conversão. | Mantenha deduplicação e origem dos valores. Preserve a reversão ao mexer em importações. |
| Consulta | Conversas, conhecimento, aprendizados, embeddings e grafo. | Preserve escopo, evidências e decisões do usuário sobre memória. Use dados fictícios em testes. |
| Persistência local | `data/crm.sqlite` e arquivos auxiliares do SQLite, `data/.secret.key`, `data/baileys-auth/`, `data/media/` e `data/audio/`. | Restrinja acesso, mantenha a chave junto do backup protegido e evite incluir dados, mídias ou credenciais em commits e capturas. |

O servidor cria estruturas durante a inicialização e cada domínio pode aplicar mudanças de esquema. Para alterar tabelas, valide abertura de uma base nova e de uma cópia representativa de uma base antiga. Antes de atualizar um ambiente existente, preserve um backup consistente de `data/`. Use um método compatível com SQLite em WAL ou pare a instância antes da cópia. Teste a restauração em ambiente separado. [Esquema inicial](../server/db.mjs), [chave local](../server/garimpo-system.mjs), [banco na auditoria histórica](audit/07-BANCO-DE-DADOS.md)

O [Dockerfile](../Dockerfile) compila a interface, instala dependências de produção e executa como usuário `node`, com volume em `/app/data`. Em VPS, mantenha acesso inicial restrito durante o cadastro do primeiro administrador. Use HTTPS no proxy para acesso externo, mídia do navegador, callbacks OAuth e webhooks conforme a integração. Configure `TRUST_PROXY` para os proxies realmente usados e verifique a URL de retorno do Google no painel. [Implantação no README](../README.md#instalação-e-execução)

## 7. Como desenvolver e validar uma mudança

1. Comece pela tela ou contrato de integração. Siga o `fetch` até a rota e localize a função de domínio. Confirme os consumidores relacionados, incluindo API V1, MCP, Consulta e indicadores, quando aplicável.
2. Reuse o serviço de domínio ao implementar uma nova entrada. Para alterações de SQLite, inclua a atualização de dados existentes e trate falhas parciais. Para chamadas que afetam terceiros, registre o estado da operação e considere retomada e deduplicação.
3. Atualize os tipos em `src/types.ts` quando fizerem parte do contrato da interface. Use `emitOrvilaSync` nas mutações que precisam atualizar outros módulos. Confira a atualização na tela de origem e em outra tela que consuma o mesmo dado.
4. Confira autorização e validação dos dados na rota. Preserve as fronteiras de sessão, API V1, MCP e webhooks. Trabalhe com chaves e números de teste ao validar integrações.
5. Execute a suíte e valide os resultados nas telas. Nos fluxos com dados acoplados, verifique as relações que precisam permanecer consistentes depois de falha, repetição ou cancelamento.

```powershell
npm run typecheck
npm run build
npm test
```

Para investigar um arquivo isolado no PowerShell, rode o comando abaixo em um terminal separado. As variáveis de teste devem ficar nesse terminal.

```powershell
$env:NODE_ENV = 'test'
$env:ORVILA_TEST_MEMORY = '1'
node scripts/test-finance-3.0.mjs
```

O [runner](../scripts/run-tests.mjs) executa cada `scripts/test-*.mjs` em um processo próprio com banco em memória. Ele pula `test-consult-2.1.mjs` e `test-consult-3.0.mjs` por dependerem de uma base de referência externa ao teste. O [servidor de teste](../scripts/lib/servidor-de-teste.mjs) abre uma porta livre em loopback e cria uma sessão de administrador para testes HTTP. Em ambiente isolado, conceda acesso ao loopback para esses testes. Mesmo com SQLite em memória, alguns testes exercitam arquivos no disco.

| Mudança | Verificação de ponta a ponta |
| --- | --- |
| Inbox, mídia ou IA | Receber mensagem, conferir Inbox e ficha 360°, verificar envio e falha de envio, e testar pausa humana e follow-up. [Testes](../scripts/test-whatsapp-midia-recebida.mjs) |
| Pedido, estoque ou caixa | Criar pedido com produto, variar a quantidade, confirmar, cancelar ou reabrir. Conferir estoque, histórico e título. Simular pagamento parcial, total e estorno. [Estoque](../scripts/test-estoque-quantidade-pedido.mjs), [financeiro](../scripts/test-finance-3.0.mjs) |
| Agenda | Verificar conflitos, fuso, persistência local e ciclo de sincronização. Use um calendário de homologação para confirmar o OAuth externo. [Teste](../scripts/test-agenda-disponibilidade.mjs) |
| Rastreamento | Conferir evento, vínculo com a origem, importação, reversão e deduplicação. [Teste](../scripts/test-tracking-3.0.mjs) |
| Consulta | Fazer pergunta principal e follow-up. Verificar evidências, comportamento com dados ausentes e revisão de ações. [Teste](../scripts/test-consult-operational.mjs) |
| Implantação | Testar health, autenticação inicial, carregamento do build e persistência após reinício. [Workflow Docker](../.github/workflows/docker.yml) |

A [CI principal](../.github/workflows/ci.yml) declara checagem de tipos, build e testes no Ubuntu com Node 22 e 24. O workflow Docker também comprova inicialização, persistência e resposta do contêiner quando executado. Confirme a presença do check no SHA enviado. Na verificação anterior deste fork, o commit `ed0b28a` ainda não tinha execução ou check registrado no GitHub Actions.

## 8. Melhorias recomendadas

| Prioridade | Melhoria | Evidência e critério de aceite |
| --- | --- | --- |
| P0 | Confirmar disparo da CI no fork e incluir Windows | O fork não retornava execução para o SHA verificado, e a CI declarada só usa Ubuntu. O defeito de caminho corrigido em `ed0b28a` é um caso concreto. Critério: push de homologação e PR registram checks para o SHA correto, com Node 22 e 24 no Linux e pelo menos Node 24 no Windows. [Workflow](../.github/workflows/ci.yml) |
| P0 | Aplicar as mudanças de um pedido como uma unidade | A criação confirma pedido e estoque antes de sincronizar o financeiro, e uma exceção nessa sincronização é descartada. No `PATCH`, mover a etapa e alterar quantidade podem ocorrer em blocos separados. Critério: injetar falhas entre essas etapas e demonstrar que pedido, estoque, título e histórico convergem sem registros parciais ou duplicados. [Rotas de pedido](../server/index.mjs) |
| P1 | Versionar migrações e testar restauração | A evolução do esquema está espalhada pelos módulos e alguns `ALTER TABLE` têm tratamento genérico. Critério: atualizar uma base antiga de teste, reiniciar duas vezes e restaurar backup em ambiente separado, com histórico de migração e falhas identificáveis. [Esquema base](../server/db.mjs), [esquema de catálogo](../server/catalog-v3.mjs) |
| P1 | Tornar respostas pendentes e fila de envio recuperáveis | Agrupamento de mensagens, cooldown e filas usam mapas e timers em memória. Critério: reiniciar entre recebimento e envio em homologação e verificar retomada com estado auditável e proteção contra envio duplicado. Comece com uma fila persistida no SQLite antes de avaliar infraestrutura extra. [Entrada](../server/inbound.mjs), [fila de WhatsApp](../server/baileys.mjs) |
| P1 | Dar visibilidade a falhas de integração | Os módulos já têm históricos e status próprios. Acrescente uma visão que correlacione eventos de WhatsApp, calendário, anúncios e pedidos, com logs sem credenciais ou conteúdo sensível. Critério: reproduzir uma falha simulada e localizar domínio, estado e identificador de correlação. [Painel de conexões](../src/components/ConnectionsHub.tsx), [adaptadores](../server/tracking-adapters.mjs) |
| P1 | Isolar todos os arquivos de teste e criar fixtures da Consulta | O SQLite em memória não isola automaticamente mídia e sessão. Dois testes da Consulta são excluídos por dependerem de dados específicos. Critério: executar a suíte com diretórios temporários e incluir fixtures que restabeleçam a cobertura desses dois arquivos. [Runner](../scripts/run-tests.mjs), [teste de mídia](../scripts/test-seguranca-midia-recebida.mjs) |
| P2 | Extrair serviços e contratos por domínio de forma incremental | `server/index.mjs` reúne inicialização, rotas e regras de vários módulos. Comece pelo domínio de pedidos, que também precisa de consistência transacional. Critério: rotas finas, validação compartilhada e regressões dos consumidores preservadas. [Servidor](../server/index.mjs), [rotas separadas de catálogo](../server/catalog-routes-v3.mjs) |
| P2 | Explicitar o estado das capacidades por provedor | O painel pode exibir provedores com níveis diferentes de teste, importação e envio. Critério: mostrar estados distintos para configuração salva, conexão validada, capacidade disponível e ação concluída. [Conexões](../src/components/ConnectionsHub.tsx), [adaptadores](../server/tracking-adapters.mjs) |
| P2 | Avaliar execução do fluxograma com escopo explícito | Hoje o canvas persiste o desenho. Se houver demanda por execução, comece com um evento de CRM e uma ação interna reversível. Critério: validação de nós, simulação, histórico e controle de reexecução antes de ligar ações externas. [Canvas](../src/components/WorkflowCanvas.tsx), [persistência](../server/index.mjs) |

**Sequência sugerida.** Resolva primeiro o disparo da CI e a consistência dos pedidos. Em seguida, trate migrações, restauração e retomada do WhatsApp. Com essa fundação, fica mais fácil evoluir automações e integrações sem perder rastreabilidade operacional.

## Referências do projeto

- [README](../README.md), [guia de design](../DESIGN.md) e [termos de uso](../TERMOS-DE-USO.md).
- [Método da Consulta](../CONSULT-METHOD.md), [Consulta 2.0](CONSULTA-2.0.md), [Consulta 2.1](CONSULTA-2.1.md) e [Consulta Operacional](CONSULTA-OPERACIONAL.md).
- [Auditoria histórica](audit/README.md). Use o inventário para aprofundar áreas específicas e confirme no código atual detalhes de implementação e compatibilidade.
