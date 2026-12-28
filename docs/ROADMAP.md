# Pendências após a auditoria

A base de operação, fila, webhook, Inbox de texto, agentes, conhecimento, automações simples e relatórios possuem implementações persistentes. A homologação externa continua necessária e o envio permanece bloqueado por padrão.

Pendências de implementação, sem interfaces que afirmem execução inexistente:

- Anexos no compositor e no envio de campanha; player/download seguro de mídia recebida.
- Fluxo guiado de upload de mídia para criação de template e edição remota de templates existentes.
- Paginação própria para bases acima de 5.000 registros e agrupamentos acima de 1.000 membros.
- Mais gatilhos/ações de automação, inclusive webhooks externos com proteção SSRF.
- Tempo médio de resposta e métricas por coorte, reconciliação assistida de resultado incerto.
- OCR, embeddings quando a busca textual deixar de ser suficiente, horários comerciais e memória avançada.
- Provedores de IA além da OpenAI, com adaptação às capacidades de cada modelo.
- Homologação autorizada do primeiro envio real, recebimento assinado, entrega/leitura e atendimento IA com conta real.

O [relatório de auditoria](AUDITORIA.md) registra o que foi testado e o que ainda não deve ser considerado pronto.
