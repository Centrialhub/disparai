# Validação atual

O Supabase real do projeto **DISPARAI** foi instalado e conferido. O backend está publicado; as integrações Evolution/Meta ainda não foram homologadas. O domínio Vercel foi configurado no Auth e no CORS do gateway.

| Verificação executada                 | Resultado                                                                                              |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| ESLint, TypeScript e build Vite       | Passaram                                                                                               |
| Vitest                                | 35 testes passaram                                                                                     |
| Orquestração administrativa Node      | 17 testes passaram, com API simulada                                                                   |
| Deno do gateway                       | 11 testes passaram (gateway e configuração pública), com Auth/Data API simulados                       |
| PostgreSQL 17 descartável             | 36 verificações passaram; concorrência usa sessões independentes                                       |
| Playwright                            | 8 testes passaram: modo sem configuração, fluxo autenticado simulado e build de produção sem variáveis |
| Bundle de deploy Edge                 | Deno check passou                                                                                      |
| Supabase real                         | 30 tabelas com RLS; 45 políticas públicas; 3 políticas Storage; dois buckets privados                  |
| Isolamento remoto                     | Teste SQL transacional passou; fixtures e usuários temporários foram revertidos                        |
| Função gateway real                   | ACTIVE v1; requisições sem sessão e com sessão inválida retornaram 401                                 |
| Auth remoto                           | Senha mínima de 10 caracteres, confirmação mantida e redirects locais/Vercel configurados              |
| Frontend configurado                  | Tela real de login renderizada em Chromium sem erros de página                                         |
| Credencial administrativa no frontend | Ausente dos arquivos JavaScript de produção                                                            |

O teste remoto em `supabase/tests/remote-isolation.sql` exercita leitura de duas empresas, escrita cruzada negada, RPC de credenciais inacessível ao cliente, unicidade de evento e controle de conversa com compare-and-swap. O script termina com ROLLBACK: nenhuma fixture permanece como indicador real.

O motor de IA não foi implementado nesta fase. Os testes de transferência validam o estado e as condições no banco; não representam respostas reais de modelo. A idempotência de webhook foi testada como restrição de banco; o endpoint de webhook da Fase 2 ainda não existe.

Os testes autenticados de navegador interceptam a API com fixtures locais e verificam sessão, criação de empresa e inserção do contato com a empresa e telefone normalizado. Não criam usuários nem contatos no projeto real. Os testes de publicação usam um build sem variáveis Vite, verificando o carregamento da configuração pública e o bloqueio com opção de nova tentativa quando ela falha.

A função pública real retorna somente URL e chave publicável; a correspondência com a configuração autorizada foi conferida sem registrar seus valores. O preflight do gateway com a origem Vercel retornou HTTP 204 e a origem exata.

Não foram executados disparos, chamadas autenticadas à Evolution/Meta, cadastro de usuário real ou envio de e-mail. A confirmação de e-mail e o login real dependem da ação do primeiro usuário; não foram anunciados como homologados por testes simulados.

Capturas e respostas de verificação sem segredos ficam em `test-results`, ignorado pelo Git. Os tokens, valores de segredos Edge e dados pessoais não são gravados nesses relatórios.
