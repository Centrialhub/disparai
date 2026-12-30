# Instalação atual do Dispare360°

Projeto Supabase independente: `benxvkkscvnouuosdtyx` / DISPARAI. Frontend: https://disparai-iota.vercel.app/.

A aplicação utiliza 31 tabelas públicas protegidas por RLS, documentos e mídias privados, credenciais criptografadas no backend e migrations incrementais. A instalação inicial não deve ser repetida sobre este projeto.

```bash
npm run supabase:setup -- --verify
npm run supabase:operations -- --plan
```

A credencial privada `DISPARAI_SUPABASE_ADMIN_TOKEN` é usada somente pelos scripts administrativos. Ela nunca é incluída no bundle. A publicação operacional usa `npm run supabase:operations -- --apply`, restrita ao projeto DISPARAI, e mantém envios desativados durante implantação/auditoria.

Funções publicadas: `public-config`, `gateway`, `operations`, `worker` e `whatsapp-webhook`. As funções autenticadas verificam sessão e empresa dentro do handler; o worker usa segredo exclusivo e o webhook verifica a assinatura da Meta. O agendador Cron executa a cada minuto com token no Vault. Não copiar esse token para Vite, GitHub ou Vercel.

O Auth aponta para o domínio Vercel, exige senha de 10 caracteres e mantém confirmação de e-mail. Retornos locais e de produção estão autorizados. O gateway aceita a origem exata da Vercel. O frontend prioriza variáveis Vite e usa a configuração pública da instalação quando elas não estiverem no build; falha de configuração bloqueia a entrada com opção de nova tentativa.

O domínio Vercel é publicado pelo vínculo GitHub/main. Os testes locais autenticados usam respostas simuladas; o smoke test do domínio publicado é separado. Um cadastro real e a confirmação por e-mail dependem da ação do usuário.

**Envios permanecem bloqueados por OUTBOUND_ENABLED=false.** Configure o aplicativo/número Meta em Integrações e Meus números antes da homologação. OpenAI precisa chave, modelo e orçamento. A Evolution precisa versão e origem verificadas. Veja [AUDITORIA.md](AUDITORIA.md) e [INTEGRATIONS.md](INTEGRATIONS.md).
