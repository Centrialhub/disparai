# Validação da primeira entrega

| Verificação executada        | Resultado                                                                                                                                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm ci com package-lock.json | Instalação reproduzível no ambiente                                                                                                                                                                      |
| ESLint                       | Passou                                                                                                                                                                                                   |
| TypeScript do frontend       | Passou                                                                                                                                                                                                   |
| Build Vite de produção       | Passou                                                                                                                                                                                                   |
| Testes Vitest                | 33 passaram: telefones, duplicados, validação de destinos, versão Graph explícita e proteção de credenciais                                                                                              |
| Deno check da Edge Function  | Passou                                                                                                                                                                                                   |
| Testes Deno do gateway       | 7 passaram: métodos, CORS, sessão exigida, validação de ação, papel e empresa; Auth/Data API simulados, sem chamadas externas                                                                            |
| PostgreSQL 17 descartável    | 36 verificações passaram, incluindo migrations, RLS, permissões, FK multiempresa, fila idempotente, concorrência entre sessões, pausa, opt-out, Storage, snapshots de templates, agrupamentos e exclusão |
| Playwright com Chromium      | 4 passaram: navegação, importação CSV, tema persistente, viewport móvel e rotas dos módulos                                                                                                              |
| Servidor de desenvolvimento  | HTTP 200 no loopback e IP de rede do ambiente, com entrypoint da aplicação                                                                                                                               |

Os testes de concorrência usam conexões PostgreSQL independentes. Não são Promises em um banco serializado em memória. Auth/Storage dos testes SQL são um bootstrap de schemas/papéis, sem um serviço Supabase remoto.

As capturas desktop/mobile ficam em test-results (ignorado pelo Git). Não usam dados reais nem exibem indicadores inventados.

## Atualização: conexão pública do projeto

A URL e a chave pública foram configuradas no ambiente. O destino corresponde ao projeto independente `benxvkkscvnouuosdtyx`. A consulta somente de leitura a `/auth/v1/settings` retornou HTTP 200. A consulta à tabela organizations retornou HTTP 404 / PGRST205: a API ainda não encontra a estrutura do aplicativo. Não foram criados usuários nem alterados dados remotos nesta verificação.

O instalador gerado `supabase/INSTALAR-DISPARAI.sql` reúne as migrations em uma transação. A chave pública não oferece permissão administrativa para aplicar DDL ou publicar funções; a instalação remota precisa ocorrer pelo painel já autenticado do proprietário ou por uma conexão administrativa segura.

## Não validado externamente

O novo Supabase foi criado, mas a URL/versão da Evolution instalada ainda não foi fornecida. Ainda não foram executados login por e-mail real, aplicação remota de migrations, Data API/Storage HTTP reais, deploy Edge, acesso Evolution da instalação do usuário, Graph Meta com WABA real, deploy Vercel ou disparo WhatsApp.

A transferência humana testada cobre o estado no banco e compare-and-swap. Não valida um motor de IA em execução: o motor pertence à Fase 3. A unicidade de webhook foi testada no banco; não existe endpoint de webhook da Fase 2 nesta entrega. Nada foi enviado, nenhuma conexão existente foi alterada e a CentrialHub não foi acessada.

## Automação administrativa preparada

O comando `supabase:setup` está pronto e foi executado em modo plano, sem acesso de escrita remoto. Nove testes de orquestração passaram com a API simulada: proteção do destino, nome do projeto, recusa de estrutura existente, falta de credencial, falhas HTTP, resultado incerto sem retry e exigência de 30 tabelas com RLS. Isso não comprova a instalação remota, que segue pendente do segredo administrativo.

O ambiente foi publicado e restaurado na mesma versão publicada. A URL e chave pública continuam disponíveis, mas não há binding HTTP de credencial administrativa ativo. A automação aceita agora `DISPARAI_SUPABASE_ADMIN_TOKEN` como variável privada direta. Dez testes de orquestração passaram, incluindo a garantia de que nenhuma variável VITE é usada como credencial administrativa. A criação remota das tabelas continua pendente.
