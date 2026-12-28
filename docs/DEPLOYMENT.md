# Disparai: estado da instalação

O Supabase do Disparai foi configurado automaticamente na referência `benxvkkscvnouuosdtyx`, projeto **DISPARAI**, independente da CentrialHub.

## Banco

- 30 tabelas públicas do aplicativo, todas com RLS habilitada.
- 45 políticas nas tabelas públicas e 3 políticas de arquivos privados.
- Buckets `documents` e `media` privados, com limites definidos nas migrations.
- Funções de criação de empresa, consentimento, campanhas e controle de conversa instaladas.
- Clientes não podem alterar membros, aprovar templates nem acessar o schema privado.
- Histórico das migrations `202612280001` e `202612280002` registrado no formato oficial da CLI Supabase.
- Testes transacionais remotos validaram isolamento de duas empresas, bloqueio de escrita cruzada, proteção de credenciais, idempotência de webhook e transferência humana com versão de controle. Todas as fixtures foram revertidas.

Para conferir sem modificar registros:

```bash
npm run supabase:setup -- --verify
```

Não execute `--apply` novamente: a proteção recusa instalar sobre uma estrutura existente. Futuras alterações de schema devem usar migrations incrementais.

## Backend e autenticação

A Edge Function `gateway` está publicada e **ACTIVE**, versão 1. O JWT é validado explicitamente por `auth.getUser` dentro da função. Foram testadas duas requisições reais: sem sessão e com sessão inválida; ambas retornaram HTTP 401 com a resposta do handler.

A chave de criptografia foi gerada e armazenada exclusivamente nos segredos da Edge Function. Não está no repositório, no frontend ou nos relatórios. O processo preserva uma chave existente e não faz rotação silenciosa.

O Auth exige no mínimo 10 caracteres e mantém confirmação de e-mail ativa. O `site_url` é `https://disparai-iota.vercel.app`; a raiz e `/recuperar-senha` estão autorizadas como retorno. Os retornos locais foram preservados. O gateway aceita a origem exata da Vercel e as origens locais, sem curingas para operações autenticadas.

A publicação existente na Vercel não continha as variáveis públicas do Supabase. O cliente agora prioriza `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` quando fornecidas; em builds de produção sem essas variáveis, carrega a configuração da função pública `public-config` do projeto DISPARAI **antes** de renderizar o aplicativo. Em caso de falha, apresenta uma tela de reconexão em vez de abrir telas sem persistência.

Essa função retorna exclusivamente a URL pública e a chave `sb_publishable_`, armazenada como `PUBLIC_BROWSER_KEY` no backend. Recusa servir chaves privadas, não retorna outros segredos e não concede acesso a dados. Auth e RLS continuam obrigatórios. Nenhum valor de chave foi incluído no Git. Para usar outro projeto, forneça as duas variáveis Vite durante o build; o fallback é específico desta instalação.

O ajuste administrativo reproduzível está em `npm run supabase:production -- --plan` (sem alterações) e `--apply` (projeto e domínio fixos, com validação prévia da chave pública). Ele preserva a chave de criptografia, a confirmação de e-mail e as demais configurações do Auth. Ao mudar de domínio, revise a constante de origem e as listas de redirecionamento/CORS antes de aplicar.

A tela de login foi renderizada em Chromium com a configuração real do projeto. Nenhum usuário real foi criado e nenhum e-mail de teste foi enviado. A validação completa de cadastro, confirmação e login depende do primeiro usuário e da URL final.

## Pendências externas

- URL HTTPS, versão instalada e credenciais da Evolution, para configurar apenas instâncias oficiais autorizadas.
- Credenciais Meta e conta/número oficiais para homologar templates e qualidade do número.
- Cadastro do primeiro usuário do Disparai e criação da empresa pelo fluxo autenticado.

Nenhum disparo foi realizado, nenhuma instância existente da Evolution foi alterada e a CentrialHub não foi acessada. Fila com dispatcher/webhooks, Inbox e IA continuam sujeitos ao roadmap; a instalação do banco não habilita esses módulos automaticamente.
