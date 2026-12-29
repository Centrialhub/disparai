# Pendências após a auditoria

A base de operação, fila, webhook, Inbox de texto, agentes, conhecimento, automações simples e relatórios possuem implementações persistentes. A homologação externa continua necessária e o envio permanece bloqueado por padrão.

Pendências de implementação, sem interfaces que afirmem execução inexistente:

- Anexos livres no compositor e cabeçalhos de campanha em vídeo/documento; player/download seguro de mídia recebida. Campanhas com cabeçalho IMAGE já usam upload privado e preparação na Meta.
- Fluxo guiado de upload de mídia para criação de template e edição remota de templates existentes.
- Paginação da visão global de contatos acima de 5.000 registros e edição de agrupamentos acima de 1.000 membros. A consulta de leads por campanha/lista já tem paginação própria de 100 registros.
- Mais gatilhos/ações de automação, inclusive webhooks externos com proteção SSRF.
- Tempo médio de resposta e métricas por coorte, reconciliação assistida de resultado incerto.
- OCR, embeddings quando a busca textual deixar de ser suficiente, horários comerciais e memória avançada.
- Provedores de IA além da OpenAI, com adaptação às capacidades de cada modelo.
- Homologação de entrega de marketing após regularizar o faturamento Meta e homologação de atendimento IA com conta real. Recebimento assinado e resposta humana já foram verificados; o teste pontual com imagem recebeu erro Meta 131042 de pagamento.

O [relatório de auditoria](AUDITORIA.md) registra o que foi testado e o que ainda não deve ser considerado pronto.
