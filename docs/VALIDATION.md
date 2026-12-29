# Validação

O relatório completo está em [AUDITORIA.md](AUDITORIA.md), incluindo matriz de módulos, limitações e condições de homologação externa.

| Suíte                     | Cobertura                                                                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint, TypeScript, build | Código frontend e scripts; compilação de produção                                                                                                                     |
| Vitest                    | 50 testes de contatos, importação, configuração pública e segurança                                                                                                   |
| Node                      | 21 testes dos instaladores e proteções da API administrativa                                                                                                          |
| Deno                      | 32 testes de gateway, operações protegidas, worker bloqueado, assinatura Meta, payload e parsers PDF/DOCX                                                             |
| PostgreSQL 17             | 50 verificações agrupadas; isolamento, permissões, concorrência com sessões distintas, fila, idempotência, conhecimento, relatórios, pausa da IA e atendimento humano |
| Playwright                | 28 testes; todas as rotas, persistência com API simulada, CSV/XLSX, controle humano, automações, permissões e responsividade                                          |
| Supabase remoto           | Metadados, RLS, migrations, funções e Cron; fixtures transacionais revertidas; saúde sem processamento                                                                |
| Vercel                    | Smoke separado de configuração pública, login e proteção das rotas privadas                                                                                           |

As suítes automatizadas não realizam disparos, alterações de instâncias Evolution, chamadas pagas a IA nem criação de contas reais para testar e-mails. APIs simuladas nos testes de navegador não constituem homologação dos provedores. Testes reais pontuais exigem autorização específica e têm seu resultado registrado separadamente; não autorizam ativação geral do worker.

Os arquivos em `test-results` são ignorados pelo Git e contêm apenas evidência sanitizada. Fixtures em `tests/fixtures` são documentos sintéticos criados para testar os parsers e não entram como dados do aplicativo.

A cobertura de imagem inclui MIME e limite de 5 MB, caminho privado e isolamento por empresa/número, upload multipart na Meta com credencial somente no backend, payload IMAGE/QUICK_REPLY, recusa de ID de mídia arbitrário, bloqueio de envio após mudança da reserva, upload/prévia/salvamento de rascunho no navegador e preservação de recibos antecipados em mensagens e destinatários da campanha.

Teste real pontual autorizado: um template MARKETING aprovado com cabeçalho IMAGE, preparado na Meta por upload privado, foi solicitado para um único destinatário. A API respondeu HTTP 200, mas o webhook assinado confirmou falha **131042 (Business eligibility payment issue)**, informando ausência de forma de pagamento na WABA. Isso valida upload, payload aceito e retorno assíncrono de falha; **não comprova entrega da imagem**. Não houve nova tentativa após essa solicitação, nenhum outro destinatário foi incluído, o consentimento temporário de teste foi revogado e `OUTBOUND_ENABLED=false` foi mantido. A migration `202612280015_template_delivery_errors.sql` persiste o código Meta e o painel/exportação exibem a causa, sem confundir aceite da API com entrega.

Modo humano isolado: testes de backend confirmam reserva apenas de jobs humanos, preservando jobs de IA e ignorando campanhas/geração de IA. O teste de navegação permite digitar/enfileirar uma resposta com o flag geral desligado e bloqueia uma conversa fora da janela de 24 horas. O teste usa API simulada e não envia mensagens reais.

Bases de campanha: teste Playwright importa CSV no assistente, reutiliza contato existente, evita repetição do arquivo, salva a campanha com lista associada e abre os leads em Contatos por campanha/lista. Verifica ausência de contatos externos à base, busca, recarga da página e largura no celular. As verificações transacionais de PostgreSQL incluem rollback de importação inválida, repetição idempotente, preservação de cadastro, bloqueio de atendente, isolamento de índices/leads/listas, vínculo de origem, independência do conjunto de destinatários e paginação de 101 leads. Nenhum envio real é solicitado por esses testes.

Revisão adicional de importação: teste transacional no Supabase real confirmou a criação da lista e a leitura da associação do contato, com ROLLBACK e comparação dos totais antes/depois. Nenhuma lista/contato de teste permaneceu e nenhuma mensagem foi enfileirada. As novas verificações incluem CSV brasileiro/Windows-1252/UTF-16, cabeçalho inválido, lista só com telefones, preservação da primeira linha sem cabeçalho, registro inválido anterior a duplicado válido, XLSX com e-mail/campos personalizados salvo e consultado após recarregar, além de recuperação do importador depois de erro.

Entrada de arquivos: o teste de clique real espera o evento `filechooser` antes de fornecer a planilha, além dos testes que usam `setInputFiles`. O seletor original e a nova área abriram o evento em Chromium; isso não comprova que a janela nativa abre no navegador integrado do usuário. Os testes adicionais arrastam um File via DataTransfer e importam dados colados do Excel até o salvamento da base e sua seleção na campanha. A colagem permite completar a entrada de dados sem depender da janela nativa.
