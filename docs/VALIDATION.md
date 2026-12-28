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

## Não validado externamente

O usuário informou que ainda não criou o novo Supabase e não forneceu URL/versão da Evolution instalada. Portanto, ainda não foram executados login por e-mail real, aplicação remota de migrations, Data API/Storage HTTP reais, deploy Edge, acesso Evolution da instalação do usuário, Graph Meta com WABA real, deploy Vercel ou disparo WhatsApp.

A transferência humana testada cobre o estado no banco e compare-and-swap. Não valida um motor de IA em execução: o motor pertence à Fase 3. A unicidade de webhook foi testada no banco; não existe endpoint de webhook da Fase 2 nesta entrega. Nada foi enviado, nenhuma conexão existente foi alterada e a CentrialHub não foi acessada.
