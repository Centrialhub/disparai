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
