# Disparai · IntegraLabs

Plataforma multiempresa de campanhas oficiais pelo WhatsApp. React 19, TypeScript, Vite, Tailwind 4, componentes no padrão shadcn/ui (Radix), Lucide e Supabase. A identidade visual é própria; nenhum screenshot WaTools foi fornecido nesta conversa.

## Estado desta entrega

A fundação da Fase 1 está implementada com operações reais de banco e adaptadores de backend. **Ainda não é uma instalação de produção pronta para disparos.** O projeto Supabase independente já foi criado e a conexão pública foi validada. As 30 tabelas com RLS e o backend gateway já foram instalados e validados; a URL e a versão da Evolution instalada não foram fornecidas. As alterações remotas ficaram restritas ao novo projeto Disparai. A CentrialHub e as instâncias existentes da Evolution não foram alteradas. Nenhuma mensagem foi enviada.

Implementado:

- Login, cadastro, confirmação por e-mail pelo Supabase Auth e recuperação de senha; criação e seleção de empresas.
- Layout responsivo em português, sidebar recolhível, Inter local e temas claro/escuro.
- Schema completo com 30 entidades públicas, índices, relações compostas entre empresas, RLS e armazenamento privado.
- Contatos: cadastro, edição, importação CSV/XLSX, mapeamento de nome/telefone, normalização, revisão de duplicados, modelo CSV, busca, consentimento com evidência, descadastro, listas, etiquetas, exportação dos campos cadastrais e exclusão dos registros vinculados.
- Evolution: configuração cifrada, teste de versão, sincronização de instâncias oficiais autorizadas e cadastro **explícito** de nova instância oficial. Adaptador revisado contra a fonte oficial 2.4.0; outras versões são bloqueadas até revisão. Não há comandos de reinício, logout, QR Code ou alteração de webhooks existentes.
- Meta: validação da relação WABA/número, sincronização paginada e transacional dos templates, status real, filtros e detalhes. Criação de templates de texto fixo Marketing/Utility. Templates Authentication, com mídias, variáveis e botões existentes são sincronizados e visualizados; sua criação avançada permanece pendente.
- Campanhas: assistente de cinco etapas, seleção de contatos/listas, template aprovado, prévia de texto, variáveis de corpo, revisão e agendamento desejado em **rascunho**. RPCs transacionais para preparar fila, pausar, retomar e cancelar; sem dispatcher habilitado.
- Indicadores consultam o banco; mostram `—` sem conexão. Não há dados de demonstração tratados como reais.
- Auditoria, isolamento de credenciais, validação de destinos, verificação de permissões no backend e checagem explícita do JWT.

As áreas das Fases 2–4 estão identificadas como indisponíveis, com a estrutura de dados preparada. Não simulam chat, IA ou relatórios.

## Executar localmente

Requer Node.js 22.12 ou superior (validado no Node 24).

```bash
npm ci
cp .env.example .env
# Preencha somente VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no frontend.
npm run dev
```

Sem as duas variáveis públicas, a aplicação abre no estado de configuração inicial e impede gravações; não cria uma sessão fictícia nem persiste dados de negócio em localStorage. O tema visual é a única preferência persistida localmente.

A aplicação usa a porta 3000. Abra uma prévia do ambiente somente quando solicitado. Cada tarefa na nuvem já é isolada; utilize este checkout, sem criar worktrees desnecessárias.

## Instalar o banco automaticamente

A automação usa a API administrativa oficial do Supabase e requer um Personal Access Token em uma variável de ambiente privada `DISPARAI_SUPABASE_ADMIN_TOKEN`. A alternativa `SUPABASE_ACCESS_TOKEN` também é aceita quando o segredo HTTP estiver efetivamente disponível ao processo. Os pedidos administrativos são enviados exclusivamente a `api.supabase.com`. Não use a chave pública do aplicativo para essa operação e não coloque o token no Git ou em variáveis VITE_. A referência de destino é fixa no projeto Disparai; o script valida referência, nome, disponibilidade e ausência de uma estrutura existente antes de aplicar as migrations.

```bash
npm run supabase:setup -- --plan    # não usa rede nem credenciais
npm run supabase:setup -- --apply   # somente instalação inicial em banco vazio
npm run supabase:setup -- --verify  # verifica uma instalação existente
npm run supabase:backend -- --plan # plano de publicação de backend para um projeto novo
npm run test:provision             # valida a orquestração com respostas simuladas
```

A execução requer Node 24 com suporte a `--use-env-proxy`. O transporte preserva o proxy/trust do ambiente. Só anuncia sucesso após verificar as 30 tabelas com RLS. Não repete operações de escrita após erro ou resultado incerto. O endpoint oficial de consultas da Management API está em Beta/experimental, conforme o contrato publicado; revalide o contrato antes de mudar a integração.

A instalação administrativa já foi executada no projeto Disparai. As 30 tabelas com RLS foram verificadas remotamente, assim como os buckets privados e as políticas. A função gateway foi publicada e testada. Consulte [Estado da instalação](docs/DEPLOYMENT.md). Para conferências futuras use `npm run supabase:setup -- --verify`, sem reaplicar a instalação. O arquivo SQL abaixo é uma alternativa para quem prefere instalar pelo painel; não é obrigatório usar o processo manual.

## Instalar o banco pelo painel do Supabase

A chave pública conecta o aplicativo; ela não permite criar tabelas ou publicar Edge Functions. Para instalações novas sem credencial administrativa disponível no processo, o SQL Editor do projeto também pode ser utilizado:

```bash
npm run db:bundle
```

O comando gera `supabase/INSTALAR-DISPARAI.sql`, sem credenciais. Copie o conteúdo completo para uma nova consulta no SQL Editor do projeto Disparai e execute. O arquivo reúne as migrations em uma transação, aplica RLS e cria buckets privados. Não envia mensagens e não altera a Evolution. O arquivo gerado é validado pelo teste PostgreSQL. Não repita no mesmo banco se já houver uma estrutura instalada.

O bundle atual registra automaticamente o histórico compatível com a CLI. As duas versões iniciais já estão registradas no projeto real. Não reaplique as migrations iniciais; use migrations incrementais para mudanças futuras.

## Preparar o Supabase e as integrações

Siga [Instalação e publicação](docs/SETUP.md) e [Integrações e segurança](docs/INTEGRATIONS.md). Use **um novo projeto exclusivo**. Nunca execute as migrations na CentrialHub ou em um banco compartilhado existente.

## Verificações

```bash
npm run check          # lint, TypeScript, testes unitários e build
npm run check:edge     # TypeScript da Edge Function com Deno
npm run test:edge      # autorização HTTP com Auth/Data API simulados, sem chamadas externas
npm run test:db        # PostgreSQL 17 descartável via Docker, incluindo concorrência real
npm run test:e2e       # Chromium, navegação e importação sem Supabase configurado
```

`test:db` cria e remove seu próprio container, com porta aleatória vinculada exclusivamente a 127.0.0.1. Não usa DATABASE_URL, credenciais Supabase nem bancos existentes. O bootstrap emula os papéis Auth/Storage do Supabase no PostgreSQL; não substitui homologação de Auth, PostgREST, Realtime, Storage HTTP ou Edge Functions em um projeto Supabase real.

Para E2E, usa Chromium do sistema quando disponível. Alternativamente: `npx playwright install chromium`. O teste não efetua disparos ou mutações em provedores.

## Próximas entregas e limites

Consulte [Escopo e pendências](docs/ROADMAP.md). Em especial, o envio real, os webhooks autenticados e o processamento da fila dependem da Fase 2. A presença das tabelas ou RPCs de fila **não** significa que um worker esteja executando. O motor de IA ainda não existe: os testes de transferência validam o estado e a concorrência no banco, não uma resposta real de modelo.

Tarifas Meta não foram configuradas: nenhuma estimativa monetária é inventada. O armazenamento deve respeitar as cotas Free documentadas em [Fontes e limites](docs/SOURCES.md).
