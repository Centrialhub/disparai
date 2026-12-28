# Validação

O relatório completo está em [AUDITORIA.md](AUDITORIA.md), incluindo matriz de módulos, limitações e condições de homologação externa.

| Suíte                     | Cobertura                                                                                                                                                             |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ESLint, TypeScript, build | Código frontend e scripts; compilação de produção                                                                                                                     |
| Vitest                    | 35 testes de contatos, importação, configuração pública e segurança                                                                                                   |
| Node                      | 17 testes dos instaladores e proteções da API administrativa                                                                                                          |
| Deno                      | 19 testes de gateway, operações protegidas, worker bloqueado, assinatura Meta, payload e parsers PDF/DOCX                                                             |
| PostgreSQL 17             | 37 verificações agrupadas; isolamento, permissões, concorrência com sessões distintas, fila, idempotência, conhecimento, relatórios, pausa da IA e atendimento humano |
| Playwright                | 17 testes; todas as rotas, persistência com API simulada, CSV/XLSX, controle humano, automações, permissões e responsividade                                          |
| Supabase remoto           | Metadados, RLS, migrations, funções e Cron; fixtures transacionais revertidas; saúde sem processamento                                                                |
| Vercel                    | Smoke separado de configuração pública, login e proteção das rotas privadas                                                                                           |

Não foram realizados disparos, alterações de instâncias Evolution, chamadas pagas a IA nem criação de contas reais para testar e-mails. APIs simuladas nos testes de navegador não constituem homologação dos provedores.

Os arquivos em `test-results` são ignorados pelo Git e contêm apenas evidência sanitizada. Fixtures em `tests/fixtures` são documentos sintéticos criados para testar os parsers e não entram como dados do aplicativo.
