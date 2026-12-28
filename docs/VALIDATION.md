# Validação atual

O Supabase real do projeto **DISPARAI** foi instalado e conferido. O backend está publicado; integrações Evolution/Meta e publicação Vercel ainda não foram homologadas.

| Verificação executada                 | Resultado                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------------------------------- |
| ESLint, TypeScript e build Vite       | Passaram                                                                                     |
| Vitest                                | 33 testes passaram                                                                           |
| Orquestração administrativa Node      | 15 testes passaram, com API simulada                                                         |
| Deno do gateway                       | 7 testes passaram, com Auth/Data API simulados                                               |
| PostgreSQL 17 descartável             | 36 verificações passaram; concorrência usa sessões independentes                             |
| Playwright                            | 4 testes passaram no modo sem configuração                                                   |
| Bundle de deploy Edge                 | Deno check passou                                                                            |
| Supabase real                         | 30 tabelas com RLS; 45 políticas públicas; 3 políticas Storage; dois buckets privados        |
| Isolamento remoto                     | Teste SQL transacional passou; fixtures e usuários temporários foram revertidos              |
| Função gateway real                   | ACTIVE v1; requisições sem sessão e com sessão inválida retornaram 401                       |
| Auth remoto                           | Senha mínima de 10 caracteres, confirmação de e-mail mantida e redirects locais configurados |
| Frontend configurado                  | Tela real de login renderizada em Chromium sem erros de página                               |
| Credencial administrativa no frontend | Ausente dos arquivos JavaScript de produção                                                  |

O teste remoto em `supabase/tests/remote-isolation.sql` exercita leitura de duas empresas, escrita cruzada negada, RPC de credenciais inacessível ao cliente, unicidade de evento e controle de conversa com compare-and-swap. O script termina com ROLLBACK: nenhuma fixture permanece como indicador real.

O motor de IA não foi implementado nesta fase. Os testes de transferência validam o estado e as condições no banco; não representam respostas reais de modelo. A idempotência de webhook foi testada como restrição de banco; o endpoint de webhook da Fase 2 ainda não existe.

Não foram executados disparos, chamadas autenticadas à Evolution/Meta, cadastro de usuário real, envio de e-mail ou deploy Vercel. A confirmação de login/cadastro ponta a ponta depende de credenciais do primeiro usuário e do domínio final.

Capturas e respostas de verificação sem segredos ficam em `test-results`, ignorado pelo Git. Os tokens, valores de segredos Edge e dados pessoais não são gravados nesses relatórios.
