# Identidade oficial — Dispare360°

- Nome: **Dispare360°**.
- Versão compacta: **Di360°**.
- Slogan: **Disparou. Respondeu. Vendeu.**
- Posicionamento: plataforma de disparos inteligentes e atendimento com inteligência artificial.

A fonte canônica é [`src/brand/identity.json`](../src/brand/identity.json). O nome oficial deve ser utilizado em todas as próximas implementações. O nome técnico `disparai`, o projeto Supabase DISPARAI, variáveis de ambiente, endpoints, URLs e chaves locais permanecem estáveis.

## Arquivos oficiais e fidelidade

Usar somente os arquivos originais fornecidos pelo usuário, sem geração por IA, redesenho, recoloração, alteração de tipografia, corte de área de respiro ou distorção. Preservar o arquivo original e suas proporções; redimensionar a apresentação com `object-fit: contain` e altura automática. Não inverter cores por filtros CSS. Quando só houver uma versão para fundo escuro, aplicá-la em uma superfície escura adequada.

A logo completa será utilizada em login, cadastro e menu expandido. A compacta **Di360°**, e não um símbolo D criado separadamente, será utilizada no menu recolhido, carregamento, favicon e ícone de aplicativo.

**Pendência atual:** as imagens estão visíveis na conversa, mas os arquivos originais não estão disponíveis no workspace nem foi fornecido link de download. O registro `assets.status` permanece `pending-originals`. O componente usa identificação textual provisória e não tenta baixar arquivos inexistentes. As imagens derivadas da etapa anterior foram removidas desta revisão e não são aprovadas como oficiais. A publicação da consolidação oficial deve aguardar os originais.

Ao receber os originais:

1. Copiar os bytes sem transformação para `public/brand`, usando a extensão real.
2. Atualizar os caminhos canônicos no JSON e registrar a origem e o SHA-256 no relatório de entrega.
3. Alterar `assets.status` para `official` somente após conferir fidelidade e carregamento.
4. Executar `npm run brand:audit -- --strict` e os testes de navegação da marca.

## Paleta e tokens

| Papel                                    | Valor / fonte                             |
| ---------------------------------------- | ----------------------------------------- |
| Preto grafite                            | `#101318`                                 |
| Branco                                   | `#FFFFFF`                                 |
| Verde de apoio                           | `#16B364`                                 |
| Superfícies, bordas e textos secundários | Cinzas neutros em `src/styles/tokens.css` |

Os três primitivos da marca são injetados no HTML pelo Vite a partir do JSON canônico. `src/styles/tokens.css` centraliza cores semânticas, temas claro/escuro, espaçamentos, raios e sombras. Os aliases antigos `--green`, `--bg`, `--text` etc. permanecem para compatibilidade com os componentes. A camada `src/styles/brand.css` aplica a identidade sem duplicar os valores da paleta.

Verde somente em ações principais, estados positivos e acentos estratégicos. Botões usam verde de apoio com texto escuro para legibilidade. Não usar neon em superfícies, textos ou contornos luminosos. As cores originais das logos não são modificadas. Evitar efeitos gamer, gradientes decorativos exagerados e novos estilos locais com valores de marca duplicados.

## Metadados e e-mails

`src/lib/brand.ts` centraliza títulos e identificação do produto. As rotas recebem títulos específicos com a marca. Login, cadastro, recuperação e nova senha mantêm suas operações existentes. SEO, Open Graph, Twitter e identificação de aplicativo são gerados da configuração canônica.

`npm run brand:emails` gera seis modelos locais de autenticação e suas referências em `supabase/config.toml`. Os links `{{ .ConfirmationURL }}` e o código `{{ .Token }}` são preservados; o comando não acessa a rede e não envia e-mails. A publicação desses modelos no serviço de autenticação em produção é uma etapa separada e não ocorreu nesta revisão.

Não há Super Admin, landing page pública ou manifesto PWA neste checkout. Não foram criadas funcionalidades ou rotas novas para essas superfícies.

## Auditoria

- `npm run brand:audit`: verifica referências antigas, identificadores preservados, superfícies existentes, e-mails e disponibilidade das logos.
- `npm run brand:audit -- --strict`: bloqueia a aprovação oficial enquanto faltarem os originais.
- `npm run brand:audit -- --write`: atualiza `docs/audit/official-brand.json`.

Uma mensagem legada de convite no banco é traduzida na apresentação pelo cliente. O texto SQL histórico não foi alterado por motivo de rebranding. Conteúdo digitado por clientes e URLs não são reescritos.
