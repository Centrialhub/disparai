# Integrações operacionais

## Meta Cloud API

Cadastre App Secret, token de verificação e versão Graph exclusivamente pelo [provisionamento administrativo no backend](BACKEND-CREDENTIALS.md). O painel Integrações mostra apenas o estado da configuração. O backend criptografa esses dados por empresa. Use um aplicativo Meta dedicado ao Dispare360° ou uma assinatura adicional autorizada, sem substituir callbacks usados pela CentrialHub/Evolution. Copie a URL de callback exibida, confirme-a nesse aplicativo Meta e assine o campo `messages`. O handshake verifica o token e os POSTs verificam a assinatura HMAC do corpo bruto antes de persistir eventos.

Provisione o Access Token pelo backend, por empresa/número. Em Meus números, conecte Meta Cloud somente com nome, WABA ID e Phone Number ID. O backend consulta a relação WABA/número e os dados comerciais retornados pela Meta. Isso não registra ou migra um número e não altera uma instância Evolution. Um número já vinculado a Evolution deve usar a configuração Meta da conexão existente.

O envio usa `POST /{phone-number-id}/messages` na versão Graph configurada. Templates usam `/{waba-id}/message_templates`; aprovação nunca é simulada. A exclusão é real, exige confirmação e preserva o registro histórico local como DELETED após confirmação da API.

## Templates com imagem

Na etapa de mensagem da campanha, selecione um template oficial aprovado com cabeçalho IMAGE e envie a imagem JPEG ou PNG de até 5 MB. O assistente exibe a prévia e só permite continuar após a preparação na Meta. Salvar o rascunho não inicia disparos.

O navegador envia o arquivo ao bucket privado `media`, sob a pasta da empresa, usando a sessão autenticada e as políticas de Storage. `operations` valida a empresa, o perfil administrador/supervisor, o número oficial, o caminho, os bytes e o tamanho; lê a credencial criptografada e envia o arquivo por `POST /{phone-number-id}/media`. O token Meta nunca vai para o navegador. A prévia usa URL assinada temporária do Storage.

A migration `202612280014_campaign_images.sql` cria `campaign_media` com RLS e grava a associação empresa/número/arquivo, hash SHA-256 e validade. A campanha persiste somente `HEADER_MEDIA_ASSET`; o backend resolve o ID de mídia da Meta. IDs de mídia arbitrários ou de outra empresa/número são recusados. O worker renova a mídia após 24 horas a partir do original privado, verificando seu hash, e confere novamente reserva, pausa, consentimento e conexão imediatamente antes do envio. Cabeçalho IMAGE e payload dos botões QUICK_REPLY são montados no backend. Vídeo/documento e anexos livres no chat continuam fora deste fluxo.

Preparar uma imagem não envia mensagem. Em falha de upload, a campanha permanece sem envio; uma tentativa de mensagem com resultado incerto não é repetida automaticamente.

## Evolution

O adaptador aceita as versões exatas 2.3.7 e 2.4.0, com contratos revisados. Configure `EVOLUTION_ALLOWED_ORIGIN` no backend com a origem HTTPS exata e `EVOLUTION_EXPECTED_VERSION` somente depois de conferir a instalação. URL, chave e lista de nomes autorizados ficam no backend por empresa; a interface solicita somente teste/sincronização de leitura. Com `EVOLUTION_READ_ONLY=true` (padrão seguro), o backend bloqueia criação de instâncias. Na instalação atual, somente consultas GET são autorizadas. Consulte [Evolution 2.3.7](EVOLUTION-2.3.7.md).

Esta auditoria não conectou, alterou ou reiniciou instâncias. Uma versão diferente exige validar e adaptar o contrato antes de liberar; não basta mudar uma string de versão.

## Fila, agendamento e webhooks

O script `npm run supabase:operations -- --plan` não modifica o projeto. `--apply` aplica apenas migrations ainda ausentes no projeto DISPARAI e publica as funções. O script mantém **OUTBOUND_ENABLED=false**, preserva a chave de criptografia, cria o token exclusivo do worker se ausente e configura um Cron de um minuto usando Vault.

O cron chama `worker` com token privado por uma função privada e pela extensão HTTP síncrona. O segredo não é colocado na fila gerenciada pg_net. A chamada tem timeout de 95 segundos e ocupa uma conexão do banco durante a execução. O worker reserva até 2 respostas e 2 mensagens de campanha por execução, além de 1 geração de IA; não faz varredura infinita. Há uma reserva global de execução e reservas por item/conversa. Requisições com resultado incerto não são repetidas automaticamente. Pausa/cancelamento impedem novos claims; mensagens já em trânsito precisam terminar ou expirar com estado incerto.

Para liberar envio real é necessária autorização operacional e `OUTBOUND_ENABLED=true`. A ativação da campanha também exige confirmação na interface. Implantar funções, cadastrar credenciais ou receber webhooks não autoriza o envio por si só.

## IA e conhecimento

OpenAI usa Responses API com `store:false`; somente texto/contexto e conhecimento da empresa são enviados, sem tokens de integração. O orçamento é reservado antes da chamada e atualizado com tokens retornados; uma chamada incerta mantém reserva conservadora. As tarifas são informadas pelo administrador e não presumidas pelo produto.

A configuração publicada gera uma versão. Atendimento humano, falta de conhecimento, limites, falhas de provedor e descadastro interrompem a IA. A versão de controle é conferida ao finalizar a geração e novamente ao reservar a resposta para envio.

Documentos ficam no Storage privado. O processador aceita PDF com texto, TXT e DOCX de até 5 MB e 200.000 caracteres extraídos. A indexação usa PostgreSQL FTS em português. PDF digitalizado precisa OCR externo e retorna falha explícita; o sistema não presume ter lido seu conteúdo.

Consulte [AUDITORIA.md](AUDITORIA.md) para as limitações atuais e a distinção entre testes internos e homologação real.

## Respostas manuais sem liberar campanhas

`HUMAN_REPLIES_ENABLED=true` autoriza exclusivamente jobs `sender_type=human`, criados pelo RPC autenticado `enqueue_reply`. Com `OUTBOUND_ENABLED=false`, o worker usa o modo `human_reply`: não reserva campanhas, não consome respostas de IA já pendentes e não gera novas respostas de IA. O flag geral continua necessário para campanhas e automação por IA. Ambos desligados bloqueiam todo envio.

O chat consulta essa prontidão no backend. Para responder, o contato precisa ter enviado mensagem nas últimas 24 horas e a conversa deve estar sob controle humano; um atendente deve assumir a conversa. O banco valida empresa, papel/atribuição, versão de controle, descadastro e idempotência. O worker revalida a reserva e a janela antes de enviar. A fila é verificada pelo Cron a cada minuto, com lote limitado; aceite na fila não é confirmação de entrega. O status é atualizado pelo webhook e pela atualização periódica do chat. O bloqueio de faturamento Meta em templates MARKETING continua separado desta liberação de respostas humanas.

## Bases importadas e organização por campanha

A etapa Destinatários permite importar CSV/XLSX sem sair da campanha. O importador mapeia nome, telefone, e-mail e campos personalizados, normaliza telefones e identifica linhas inválidas/repetidas. Cada importação recebe um nome e gera uma lista em `contact_lists` com associação em `contact_list_members`. Contatos já existentes na mesma empresa são reutilizados por telefone, preservando nome, e-mail e campos já cadastrados. Não se cria consentimento nem fila de mensagens pela importação.

A migration `202612280017_campaign_audiences.sql` acrescenta metadados de importação e vínculo opcional `campaigns.audience_list_id`, com chave estrangeira composta por empresa. `import_contact_list` valida todo o lote (até 5.000 contatos), exige administrador/supervisor e executa cadastro, associação e auditoria na mesma transação. A chave da importação e sua impressão do conteúdo impedem listas duplicadas em retries e recusam reutilização da chave com dados diferentes. Nome de lista existente exige outro nome ou reutilização da lista salva.

Ao selecionar uma lista, o assistente substitui a seleção anterior e mostra somente os leads dessa base; é possível desmarcar destinatários. A leitura da base é feita por RPC com escopo e limite explícito, sem truncar silenciosamente associações de outras listas. `save_campaign` recebe `audience_list` opcional e confirma que todos os destinatários pertencem à base informada. O conjunto efetivo de leads fica persistido em `campaign_recipients`, independentemente de edições futuras da lista original. Campanhas anteriores continuam consultáveis e contatos não são duplicados por campanha.

Em Contatos, as abas Todos os contatos, Campanhas e Listas importadas mantêm visões separadas da mesma base. Campanhas/listas abrem seus leads, com busca, paginação de 100 registros, exportação da página e acesso às ações existentes de cadastro/consentimento. A navegação usa parâmetros da URL e permanece na mesma base após recarregar. A consulta verifica associação à empresa no backend, inclusive para listas/campanhas de outras empresas.

O leitor aceita CSV com vírgula, ponto e vírgula ou tabulação, UTF-8/BOM, UTF-16 com BOM e CSV Windows-1252. Cabeçalhos são conferidos antes de transformar as linhas em objetos; títulos vazios/repetidos e valores excedentes geram erro visível. Linhas vazias são ignoradas. Uma lista de uma coluna contendo somente telefones pode vir sem cabeçalho; o primeiro número é preservado. Nome é opcional: sem coluna de nome, o telefone normalizado identifica o contato. Colunas Celular, Número, Fone e Tel são reconhecidas no mapeamento, que pode ser ajustado pelo usuário. Linhas inválidas não reservam telefone na deduplicação, e a tela mostra os motivos de rejeição antes de salvar.

A seleção da planilha usa uma área clicável com botão destacado e suporte a arrastar um arquivo CSV/XLSX. O nome do arquivo selecionado fica visível. Quando o seletor do navegador não abre, a opção **Colar dados da planilha** permite colar células do Excel (TSV) ou conteúdo CSV, carregar a prévia e confirmar a importação pelo mesmo RPC transacional. Cole os títulos das colunas para dados com várias colunas; listas só com telefones dispensam cabeçalho. Nenhuma dessas entradas inicia envios.

## Acrescentar e atualizar uma lista existente

Na base selecionada do assistente de campanhas, use **Adicionar contato à lista**, o lápis ao lado de cada lead para editar o nome, ou **Importar atualização**. As mesmas ações ficam em Contatos → Listas importadas → Abrir leads. A atualização aceita CSV/XLSX, arquivo arrastado e dados colados, reutilizando o importador. Ela acrescenta membros sem remover os existentes. O telefone normalizado identifica o cadastro; não se duplicam contatos na empresa nem membros da lista. O limite de entrada é de 5.000 registros por atualização e a base para campanhas permanece limitada a 5.000 membros.

Na planilha, a opção **Atualizar nomes e dados preenchidos dos contatos existentes** é desligada a cada novo arquivo e exige seleção explícita. Quando marcada, atualiza nomes informados e e-mails preenchidos, mesclando campos personalizados. Nome ausente com identificação por telefone não substitui um nome real; e-mail vazio não apaga o atual. Na edição manual, o nome/e-mail preenchidos atualizam o cadastro identificado pelo telefone, e o telefone de um contato em edição fica somente para leitura. Os cadastros são compartilhados entre as listas da empresa, como informado no formulário.

A migration `202612280018_list_updates.sql` cria o RPC `merge_contact_list` e um histórico privado de idempotência, inacessível aos clientes. A função exige administrador/supervisor, valida a lista e o lote, serializa alterações por empresa e executa criação, edição, associação e auditoria na mesma transação. Repetição da mesma solicitação retorna o resultado anterior; chave reutilizada com conteúdo diferente é recusada. A lista de campanha é recarregada preservando contatos desmarcados e selecionando os novos membros. O conjunto de destinatários de campanhas já salvas não é alterado automaticamente. Nenhuma autorização de marketing é criada por estas operações.

## Enviar agora, agendar ou salvar rascunho

A etapa Envio do assistente oferece três ações separadas. **Salvar campanha como rascunho** persiste os dados sem criar fila. **Enviar agora** e **Agendar envio** consultam a quantidade atual de contatos autorizados no backend e apresentam uma confirmação; nenhum contato sem consentimento ativo ou descadastrado é enfileirado. Sem autorizados, a confirmação fica bloqueada e o rascunho continua disponível. Agendamento exige data/hora futuras no fuso local do navegador, convertidas para UTC; a fila só fica elegível a partir desse instante. O Cron continua verificando a fila a cada minuto, com processamento em lotes limitados; "agora" significa fila disponível imediatamente, não entrega instantânea de todo o lote.

A migration `202612280019_campaign_submission.sql` implementa a consulta autoritativa e a submissão atômica com idempotência privada: o mesmo request retorna a campanha já criada sem duplicar destinatários/fila. Alterações na quantidade autorizada exigem nova revisão. Uma falha antes da ativação reverte campanha/fila juntas. Destinatários sem consentimento ficam como `skipped`, separados dos descadastrados. O backend também confere empresa, papel, número verificado, template aprovado, credenciais, webhook e parâmetros de mídia antes de aceitar a submissão.

`CAMPAIGNS_ENABLED=true` permite apenas campanhas explicitamente ativadas por usuários autorizados, independentemente de `OUTBOUND_ENABLED`. Com o flag geral desligado, o worker pode processar campanhas e respostas humanas liberadas, mas não gera IA nem consome jobs de resposta da IA. Antes de habilitar o flag na instalação atual, confira que não existem jobs de campanha pendentes/sem confirmação herdados. O flag padrão é false; implantar funções não constitui autorização para enviar.

Confirmação na fila é distinta de entrega. A tela de resultado mostra campanha na fila/agendada, quantidade incluída e excluída, e acompanha os retornos reais da Meta. Pendências da conta Meta, como o erro de faturamento 131042 observado na homologação anterior, precisam ser regularizadas no provedor; os botões não contornam essa exigência nem criam consentimento.
