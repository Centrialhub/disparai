# Fontes consultadas e limites

As páginas supabase.com, doc.evolution-api.com, developers.facebook.com e ui.shadcn.com retornaram bloqueio do proxy (HTTP 403) na consulta inicial. Os domínios necessários foram adicionados ao **rascunho** de rede do ambiente; essa gravação não aplica a política automaticamente. Para continuar sem inventar contratos, foram consultados os repositórios oficiais abaixo via GitHub. A versão instalada da Evolution e a configuração da conta Meta continuam desconhecidas.

| Tecnologia          | Fonte oficial consultada                                                                                           |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Supabase Auth React | https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/quickstarts/react.mdx               |
| RLS                 | https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/database/postgres/row-level-security.mdx |
| Cotas e billing     | https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/platform/billing-on-supabase.mdx         |
| Evolution           | https://github.com/EvolutionAPI/evolution-api/tree/43079e426c8e2627d1d0317f07d40e0ca2d1894d                        |
| Meta Business SDK   | https://github.com/facebook/facebook-python-business-sdk/tree/71a8e11d4c46c961f6b41a9391dc885258252eaa             |
| WhatsApp Node SDK   | https://github.com/WhatsApp/WhatsApp-Nodejs-SDK/tree/58ca3d5fceea604e18393734578d9a7944a37b15                      |

Evolution 2.4.0: src/api/routes/instance.router.ts, src/api/routes/index.router.ts, src/api/controllers/instance.controller.ts, src/api/services/monitor.service.ts, src/api/dto/instance.dto.ts e integração channel/meta/whatsapp.business.service.ts. Foram verificados os métodos, integração WHATSAPP-BUSINESS, identificação da versão e campos efetivamente retornados. Não é garantida compatibilidade com outra versão sem revisar sua documentação/contrato.

Meta: facebook_business/adobjects/whatsappbusinessaccount.py documenta get_message_templates, create_message_template, phone_numbers e campos/categorias. A API Graph deve usar a versão suportada pelo app real; o código não a fixa em um valor inventado. O SDK Node foi apenas referência adicional de arquitetura, sem importar seus defaults de versões antigas.

O CLI shadcn não foi executado por depender de documentação/registry não autorizado nesta sessão. Os componentes locais Button/Dialog seguem o padrão shadcn com Radix e class-variance-authority; components.json registra as convenções. Não são uma cópia da interface ou código do WaTools.

## Supabase Free

Na fonte oficial de billing consultada, o plano Free informa:

| Recurso        | Cota de referência                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Projetos Free  | 2, considerando organizações nas quais o usuário é proprietário/administrador; projetos pausados não contam |
| Banco          | 500 MB por projeto                                                                                          |
| Storage        | 1 GB                                                                                                        |
| Egress         | 5 GB                                                                                                        |
| Auth           | 50.000 MAU                                                                                                  |
| Edge Functions | 500.000 invocações                                                                                          |
| Realtime       | 2 milhões de mensagens; 200 conexões simultâneas de pico                                                    |

São cotas de referência da documentação, não uma leitura de saldo da conta do usuário. Confira a página de Usage e o plano do novo projeto antes de ativar cargas reais. Outros limites do runtime Edge e tamanho máximo de arquivos devem ser conferidos na documentação atual antes do dispatcher/IA. Não usar workers infinitos nas Edge Functions; o processamento deve ocorrer em pequenos lotes e respeitar os limites de duração e memória vigentes.

Os buckets locais limitam documentos a 10 MB e mídias a 16 MB e são privados. O importador limita planilhas a 5 MB/5.000 linhas. Estes são limites escolhidos pela aplicação, não cotas oficiais da Meta ou do Supabase. Não há política automática de expurgo que possa apagar dados do cliente; retenção deve ser definida na implantação.

## API administrativa da instalação

Contrato oficial consultado: https://github.com/supabase/supabase/blob/master/apps/docs/spec/api_v1_openapi.json. Foram verificados GET `/v1/projects/{ref}` e POST `/v1/projects/{ref}/database/query`, os campos `query`, `parameters`, `read_only` e `disable_statement_timeout`, a autenticação Bearer e a marcação Beta/experimental do endpoint SQL. Nenhum endpoint administrativo foi inferido de chaves públicas ou de sessões do navegador.

## Histórico de migrations

A definição de supabase_migrations.schema_migrations foi conferida na fonte oficial https://github.com/supabase/cli/blob/develop/apps/cli/src/command-internal/migration-history.ts: version text primary key, statements text[] e name text. O gerador mantém esse histórico junto da instalação inicial.

Na consulta real à Management API, o wrapper read_only retornou erro de prepared statement quando recebeu parameters. A verificação usa nomes constantes derivados das migrations, validados por uma expressão estrita, sem interpolar entrada do usuário, e foi confirmada remotamente.

## Fontes adicionais da auditoria operacional

- OpenAI Responses API: fonte oficial `https://github.com/openai/openai-node/blob/master/src/resources/responses/responses.ts` (consultados `input`, `instructions`, `store`, `max_output_tokens`, JSON output e usage).
- WhatsApp template/text: documentação oficial do SDK em `https://github.com/WhatsApp/WhatsApp-Nodejs-SDK/tree/main/website/docs/api-reference/messages`; `template.md` confirma parâmetros por componente. Não foi presumida compatibilidade de cabeçalhos de mídia ou Authentication com o adaptador de campanha de texto.
- Meta message templates: `facebook_business/adobjects/whatsappbusinessaccount.py` do SDK oficial confirma GET/POST/DELETE de `/message_templates` e parâmetros `name`/`hsm_id` na exclusão.
- Agendamento Supabase: `https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/functions/schedule-functions.mdx`, consultado para Cron, pg_net e armazenamento do token no Vault.
- PDF: documentação publicada de `unpdf@3.1.0`, extração de bytes com `mergePages`, testada em Deno com PDF real de fixture.
- DOCX: extração limitada do XML interno com `fflate@0.8.4` e `fast-xml-parser@5.12.2`, sem entidades externas. Uma incompatibilidade do parser Mammoth em Deno foi reproduzida em teste e a dependência foi removida; não foi contornada desativando proteções do runtime.

A versão real da Evolution do cliente ainda precisa ser fornecida/verificada. A versão Graph é configuração explícita do aplicativo Meta e não é inventada pelo código. Nenhuma consulta documental é tratada como homologação da conta do cliente.

- Transporte do agendador: https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/database/extensions/http.mdx. Consultados os tipos HTTP request/response, timeout da sessão e `http_set_curlopt`/`http_reset_curlopt`. O transporte final evita gravar Authorization na fila pg_net gerenciada.

Evolution 2.3.7: contrato conferido diretamente na tag oficial `2.3.7` (sem prefixo v):

- [Rotas de instâncias](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/routes/instance.router.ts), [controlador](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/controllers/instance.controller.ts), [retorno das instâncias](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/services/monitor.service.ts).
- [Autenticação apikey](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/guards/auth.guard.ts), [schema PostgreSQL](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/prisma/postgresql-schema.prisma), [serviço oficial Meta](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/integrations/channel/meta/whatsapp.business.service.ts).

Confirmados: GET `/`, GET `/instance/fetchInstances?instanceName=...`, cabeçalho `apikey`, retorno em lista plana, integração `WHATSAPP-BUSINESS`, `number` como Phone Number ID e `businessId` opcional. Campos privados do retorno são descartados. Nenhuma rota de alteração da instalação existente foi chamada.

## Cabeçalhos de imagem em campanhas

- Meta Media: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media — upload multipart vinculado ao Phone Number ID, JPEG/PNG e limite de 5 MB.
- Meta Templates: https://developers.facebook.com/docs/whatsapp/cloud-api/guides/send-message-templates — cabeçalho IMAGE com ID de mídia e parâmetros de resposta rápida.
- Meta Messages: https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages — aceite síncrono e confirmação assíncrona via webhook são etapas diferentes.

O teste real autorizado recebeu erro assíncrono 131042, com a descrição de pendência de pagamento da WABA. Esse bloqueio não deve ser contornado trocando a categoria do template nem repetindo o envio automaticamente.
