# Instalação e publicação

O projeto atual já está instalado: consulte [Estado da instalação](DEPLOYMENT.md). As instruções abaixo também servem como referência para uma instalação nova; não repita a criação de estrutura no banco atual. O instalador automático usa a variável privada DISPARAI_SUPABASE_ADMIN_TOKEN, e a verificação somente de leitura é `npm run supabase:setup -- --verify`.

## 1. Projeto Supabase independente

1. Preserve o nome técnico `DISPARAI` no Supabase (o produto se chama Dispare360°). Não reutilize o banco da CentrialHub.
2. Guarde a senha do banco e as chaves nos gerenciadores seguros dos serviços. Não cole segredos no chat, no Git ou em variáveis VITE_.
3. Instale a CLI oficial Supabase e autentique-se como proprietário. Vincule **apenas** o projeto novo:

```bash
supabase login
supabase link --project-ref SEU_NOVO_PROJECT_REF
supabase db push
```

Confira a referência exibida pela CLI antes de aplicar. As migrations pressupõem os schemas `auth` e `storage` gerenciados pelo Supabase. A migration 001 instala o modelo relacional e as funções; a 002 cria buckets privados e políticas. Não há seeds com contatos, empresas ou indicadores inventados.

4. Em Authentication, habilite a confirmação de e-mail, estabeleça senha mínima de 10 caracteres e configure o provedor de e-mail para produção. Revise limites de envio e proteção contra abuso do Auth.
5. Configure Site URL e Redirect URLs para a origem da Vercel e `/recuperar-senha`. No desenvolvimento, use a origem local configurada em `supabase/config.toml`.
6. No frontend, defina `VITE_SUPABASE_URL` e a chave pública anon/publishable compatível com o SDK. A chave pública é usada com RLS; a service role não pertence ao navegador.
7. Cadastre o primeiro usuário, confirme seu e-mail e crie a empresa em Configurações. A função `create_organization` atribui admin somente na nova empresa.

O papel superadministrador é atribuído exclusivamente por um operador confiável em `private.platform_admins`. Não há rota pública para essa elevação. Administradores adicionam usuários já cadastrados e alteram seus perfis em Configurações. O envio de convite por e-mail não foi implementado. Nunca permita edição direta de organization_members pelo cliente.

## 2. Edge Function

Gere uma chave aleatória de 32 bytes em Base64 para AES-256-GCM em um terminal confiável. Guarde-a no gerenciador de segredos e mantenha backup seguro: perder a chave inviabiliza a recuperação das credenciais cifradas. Não salve o resultado no repositório ou em logs.

Configure pelo painel de segredos do Supabase ou por um arquivo local ignorado com permissões restritas:

- `CREDENTIAL_ENCRYPTION_KEY`: 32 bytes em Base64, somente backend.
- `ALLOWED_ORIGINS`: origens exatas separadas por vírgula, incluindo o domínio Vercel autorizado.
- `EVOLUTION_ALLOWED_ORIGIN`: origem HTTPS exata da Evolution, sem caminho/porta/credenciais. Deve resolver para IPs públicos.
- `EVOLUTION_READ_ONLY`: mantenha `true` para bloquear criação de instâncias; ausência também bloqueia. Não habilita disparos.
- `EVOLUTION_EXPECTED_VERSION`: versão exata instalada. O adaptador aceita 2.3.7 e 2.4.0, correspondentes às fontes revisadas. Não altere apenas a string para contornar uma incompatibilidade; revise contrato e testes se a instalação for diferente.
- `META_GRAPH_VERSION`: versão Graph ativa e suportada para seu app, confirmada no painel e documentação da Meta. Nenhuma versão é presumida.

SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são injetadas pelo runtime Edge. Nunca as replique no frontend.

```bash
supabase functions deploy gateway --project-ref SEU_NOVO_PROJECT_REF
```

A verificação JWT legada da plataforma fica desativada no config **porque o handler chama auth.getUser a cada requisição**. O endpoint rejeita sessões inválidas e operações que não sejam de administradores da empresa antes de acessar credenciais. CORS não substitui essa autorização.

## 3. Configurar os provedores

1. Peça ao responsável a URL e a versão exata da Evolution instalada e revise a documentação dessa versão.
2. Autorize a origem no backend e provisione a chave e as instâncias por empresa conforme [Credenciais no backend](BACKEND-CREDENTIALS.md). Não há campo de chave no painel.
3. Testar Evolution consulta a versão e as instâncias autorizadas com a chave do backend. Sincronizar faz leitura e grava apenas metadados no novo Supabase.
4. Provisione o token Meta pelo backend para cada empresa/número. No painel, informe somente Phone Number ID e WABA ID. A função verifica a relação entre conta e número antes de vincular o token cifrado. A consulta inicial de números é limitada a 100; contas maiores exigem expansão do adaptador antes de usar números fora dessa página.
5. Sincronize os templates existentes. O novo snapshot só é aplicado após concluir a paginação; templates ausentes perdem a aprovação local.
6. O cadastro de instâncias Evolution está bloqueado. Enviar template para análise é operação externa explícita; não execute durante homologação sem autorização. O worker envia mensagens somente após a configuração completa e autorização explícita de OUTBOUND_ENABLED; veja INTEGRATIONS.md.

Não configure nem substitua webhooks de instâncias já utilizadas pela CentrialHub.

## 4. Vercel

Conecte este repositório ao GitHub e importe o projeto na Vercel. Framework Vite; build `npm run build`; diretório `dist`. Configure apenas as duas variáveis VITE_ públicas no frontend. Cada mudança de variável VITE_ exige novo build. `vercel.json` inclui fallback de rotas e headers básicos de segurança.

Atualize as URLs de Auth e ALLOWED_ORIGINS com a origem final. Links de preview temporários não devem receber acesso de produção indiscriminadamente. A publicação na Vercel é uma etapa separada do versionamento no GitHub; configure o projeto e confirme o deploy no painel antes de anunciar a aplicação em produção.

## 5. Homologação necessária antes de produção

- Confirmar cadastro, confirmação de e-mail, login e recuperação na URL final.
- Criar duas empresas com usuários distintos; tentar leitura e escrita cruzadas via Data API e Storage HTTP.
- Validar a versão e as respostas reais da Evolution em acesso somente de leitura.
- Validar token Meta com escopos mínimos e sincronizar templates de uma WABA autorizada.
- Confirmar importação e consentimento, salvar campanha de teste como rascunho e conferir auditoria.
- Habilitar disparos apenas depois de homologar os provedores, webhook e dispatcher com autorização explícita do proprietário.
