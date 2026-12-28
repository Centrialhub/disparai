# Escopo e pendências

## Fase 1 — nesta entrega

A aplicação, as migrations e as Edge Functions estão implementadas no repositório e testadas localmente. O Supabase remoto já está instalado e o gateway publicado. A integração com a Evolution instalada ainda depende de URL, versão e credenciais.

Pendências funcionais da Fase 1 que não devem ser confundidas com recursos já disponíveis:

- Construtor avançado de templates Authentication, cabeçalhos de mídia com exemplos/handles e botões; criação atual suporta texto fixo Marketing/Utility. Sincronização e detalhes preservam os componentes remotos existentes.
- Campanhas com personalização por linha de planilha, associação ativa a agentes, envio de teste e envio imediato/agendado real. Rascunhos com variáveis de corpo e agendamento desejado já são persistidos; o dispatcher pertence à Fase 2.
- Editor guiado de campos personalizados, histórico completo de atendimento e exportação LGPD integral; a coluna custom_fields e o modelo relacional estão preparados, mas os campos ainda não têm editor dedicado.
- Paginação de bases acima de 1.000 registros na interface e filtros de servidor. Hoje a interface identifica os resultados como carregados; contagens do dashboard usam consultas count exact, não estimativas. Importações são limitadas a 5.000 linhas e o banco impede duplicados além dos já carregados.
- Gestão visual de membros/invites, reconsentimento e escopo de supervisão por fila. O provisionamento administrativo e as restrições básicas de papéis existem no banco.
- Homologação do cadastro/login de um usuário real, upload/download pela aplicação e das APIs Evolution/Meta na conta do proprietário. Banco e autorização do gateway já foram verificados no Supabase real. A publicação na Vercel permanece pendente.

## Fase 2

Webhooks Meta/Evolution autenticados, dispatcher persistente, concorrência de workers, reconciliação de envios incertos, limites oficiais, resultados por campanha, relatórios e Inbox Realtime de três colunas. A aplicação não deve habilitar um botão de envio até que esse fluxo esteja homologado e autorizado.

## Fase 3

Assistente dos agentes em sete etapas, versionamento/publicação, provedores desacoplados com OpenAI primeiro, documentos PDF/TXT/DOCX, recuperação textual/vetorial, limites de consumo e motor de atendimento. Nenhuma chamada a modelos ou simulação de consumo é feita agora.

## Fase 4

Regras de automação, permissões avançadas, administração global, testes ponta a ponta com provedores de homologação, LGPD integral, retenção de dados e refinamentos.

Não há cobrança/assinaturas, n8n, integração não oficial ou extração de grupos no escopo.
