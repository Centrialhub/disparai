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

O Auth exige no mínimo 10 caracteres, mantém confirmação de e-mail ativa e aceita os retornos locais de recuperação de senha. O `site_url` continua local até existir o domínio final da aplicação. As origens do gateway incluem o desenvolvimento local; o domínio Vercel deve ser adicionado quando definido.

A tela de login foi renderizada em Chromium com a configuração real do projeto. Nenhum usuário real foi criado e nenhum e-mail de teste foi enviado. A validação completa de cadastro, confirmação e login depende do primeiro usuário e da URL final.

## Pendências externas

- URL HTTPS, versão instalada e credenciais da Evolution, para configurar apenas instâncias oficiais autorizadas.
- Credenciais Meta e conta/número oficiais para homologar templates e qualidade do número.
- Projeto/domínio Vercel para publicar o frontend e configurar as URLs definitivas de Auth/CORS.
- Cadastro do primeiro usuário do Disparai e criação da empresa pelo fluxo autenticado.

Nenhum disparo foi realizado, nenhuma instância existente da Evolution foi alterada e a CentrialHub não foi acessada. Fila com dispatcher/webhooks, Inbox e IA continuam sujeitos ao roadmap; a instalação do banco não habilita esses módulos automaticamente.
