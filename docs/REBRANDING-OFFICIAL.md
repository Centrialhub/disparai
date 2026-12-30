# Consolidação oficial — Dispare360°

## Escopo e resultado

Revisão do projeto existente, sem recriação. A identidade canônica passa a ser Dispare360°, compacta Di360°, com o slogan “Disparou. Respondeu. Vendeu.” e o posicionamento solicitado. Esta revisão permanece em preparação porque os arquivos originais das logos não chegaram ao workspace. A identificação textual provisória impede reutilizar imagens derivadas como se fossem oficiais.

## Alterações por área

| Área                              | Arquivos principais                                                                                                                                                          | Alteração                                                                                                                    |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Fonte da marca                    | `src/brand/identity.json`, `src/lib/brand.ts`, `AGENTS.md`                                                                                                                   | Nome, versão compacta, slogan, posicionamento, paleta e regras futuras                                                       |
| Design tokens                     | `src/styles/tokens.css`, `src/styles/brand.css`, `src/index.css`                                                                                                             | Primitivos canônicos, tokens semânticos, cores de tema, espaçamentos, raios/sombras e remoção dos overrides antigos de marca |
| Navegação e carregamento          | `src/App.tsx`, `src/main.tsx`, `src/components/BrandLogo.tsx`, `src/components/ProductLoading.tsx`                                                                           | Títulos por rota, menu e rodapé, compacta no carregamento e identificação textual enquanto faltarem originais                |
| Autenticação e mensagens visíveis | `src/pages/Auth.tsx`, `src/pages/Campaigns.tsx`, `src/components/IntegrationSettings.tsx`, `src/components/CompanySettings.tsx`, `src/pages/Settings.tsx`, `src/lib/data.ts` | Slogan, posicionamento e eliminação das referências antigas; tradução pontual de erro legado sem alterar o banco             |
| SEO                               | `index.html`, `vite.config.ts`                                                                                                                                               | Título, descrição, Open Graph, Twitter e metadados de aplicativo derivados da marca                                          |
| E-mails                           | `supabase/templates/*.html`, `supabase/config.toml`, `scripts/generate-brand-emails.mjs`                                                                                     | Seis modelos locais com ações de autenticação preservadas; publicação remota pendente                                        |
| Auditoria                         | `scripts/audit-brand.mjs`, `docs/audit/official-brand.json`                                                                                                                  | Inventário de referências, rotas, e-mails, logos e superfícies ausentes                                                      |
| Verificação                       | `tests/brand.test.ts`, `tests/brand-assets.test.mjs`, `tests/e2e/*.spec.ts`                                                                                                  | Identificadores, mensagens legadas, links de e-mail, rotas desktop/mobile, metadados e temas                                 |

Duas referências antigas diretas estavam em Campanhas e Integrações. Uma mensagem antiga de convite vem do banco; a apresentação agora usa a marca atual. Referências técnicas ao identificador antigo permanecem por compatibilidade.

## Preservação

Nenhuma tabela, migration, política RLS, função de envio, instância Evolution, credencial, permissão, ID, endpoint ou chave de armazenamento foi renomeada por esta revisão. Rotas e chamadas de autenticação existentes foram preservadas. Não houve envio de mensagem, e-mail real ou processamento de fila.

A inspeção somente leitura da configuração de autenticação remota não encontrou o nome antigo nos seis modelos ativos nem no nome do remetente. A revisão adicionou os modelos oficiais no repositório para futura publicação; não substituiu os conteúdos remotos existentes.

## Pendências para concluir a entrega oficial

1. Receber as logos completa e compacta como arquivos originais baixáveis (PNG/JPG/SVG) ou links de download. Não recriar a partir da imagem exibida no chat.
2. Substituir a identificação textual provisória pelos originais, registrar suas assinaturas SHA-256 e validar `brand:audit --strict`.
3. Publicar o conjunto aprovado e os modelos de e-mail. A versão de produção permanece como estava durante esta preparação.

Super Admin, landing page pública e manifesto PWA não existem no checkout; não foram inventados ou implementados nesta etapa.

## Validação

Passaram ESLint, TypeScript, build, 62 testes Vitest, 28 testes Node, 42 testes Deno, 58 verificações PostgreSQL e 55 testes Playwright. As 13 páginas existentes foram verificadas em desktop e mobile, incluindo estados de autenticação e tema escuro. A auditoria estática não encontrou rótulos antigos restantes no frontend; as ocorrências remanescentes são identificadores técnicos ou a chave de tradução da mensagem legada. A auditoria estrita de assets sinaliza a pendência dos originais por projeto, sem aprovar arquivos derivados.
