# Conversas: atendimento web e mobile

O chat preserva a API oficial da Meta e o controle de atendimento humano/IA. Nenhuma instância da Evolution é criada, atualizada ou desconectada por esta mudança.

## Experiência

- Web: lista de conversas ao lado do histórico, filtros compactos, busca por contato e painel de detalhes.
- Mobile: lista e conversa em telas separadas, retorno à lista, campo de mensagem fixo e suporte à área segura do aparelho.
- Balões, separação por dia, status de fila/envio/entrega/leitura/falha, carregamento de mensagens anteriores, atualização em tempo real com consulta periódica de contingência.
- Texto, links, emojis pesquisáveis, Enter para enviar e Shift+Enter para nova linha.
- Rascunhos locais separados por usuário, empresa e conversa. Falha de envio preserva o texto.
- Assumir/pausar IA, devolver à IA, encerrar, transferir, status comercial e observações internas preservados.
- Anexos: JPG/PNG até 5 MB; áudio e vídeo até 16 MB; PDF, documentos Office e TXT/CSV até 20 MB. Um arquivo por mensagem, com prévia e legenda quando suportada pela Meta.
- Gravação de voz de até dois minutos, conversão local para MP3 em worker, prévia antes do envio e cancelamento que encerra o microfone. Usa a permissão do navegador e não envia ao concluir a gravação.
- Resposta vinculada à mensagem original e reações nativas pela API oficial. A leitura local de conversa não dispara uma mensagem nem marca leitura no WhatsApp do cliente.
- Imagens/áudios/vídeos/documentos recebidos são consultados pelo backend mediante sessão. Mídia expirada na Meta mostra erro explícito.

Chamadas, grupos, status, edição/exclusão remota de mensagens e outros recursos do aplicativo pessoal do WhatsApp não fazem parte desta entrega. Não há controles ilustrativos para esses recursos.

## Proteção e fila

`chat-media` é um bucket privado. A política exige empresa e conversa correspondentes ao caminho do objeto. Metadados só podem ser registrados pelo backend após conferir extensão, assinatura do arquivo, tamanho e SHA-256. Objetos registrados não podem ser sobrescritos ou removidos pelo cliente. O cadastro não coloca mensagens na fila.

`enqueue_chat_message` valida vínculo da empresa, controle humano, versão do atendimento, responsável, janela de 24 horas e descadastro. A referência a mídia ou mensagem original deve pertencer à mesma conversa. A chave de idempotência impede duplicação e rejeita reutilização com outro conteúdo. A fila existente conserva suas reservas e verificação de controle imediatamente antes do envio.

Credenciais da Meta continuam exclusivamente no backend. A mídia é enviada à Meta pelo worker. URLs e tokens de download da Meta não chegam ao navegador. O cliente recebe bytes autenticados e usa uma URL Blob local. Não há URL pública para os arquivos do chat.

## Ativação do backend

O frontend mantém compatibilidade com o backend anterior: texto e emojis usam `enqueue_reply`. Os novos recursos só são ativados quando `operations.readiness` confirma `chat_media_version: 1` e o banco confirma `chat_capabilities`. Sem ambos, arquivos, áudio, respostas vinculadas e reações ficam indisponíveis, com indicação na tela.

A publicação administrativa está bloqueada enquanto `DISPARAI_SUPABASE_ADMIN_TOKEN` for recusado com HTTP 401. Isso impede aplicar a migration e publicar Edge Functions; não impede o build ou a publicação do frontend. Não substituir por chave pública, token da Meta ou API Key da Evolution.

Com a autorização administrativa restaurada, executar no ambiente protegido:

```sh
npm run supabase:chat -- --plan
npm run supabase:chat -- --apply
```

O comando direcionado aplica as migrations pendentes 24 (mídia privada) e 25 (respostas imediatas), publica `worker`, confere sua saúde e preservação das flags e então publica `operations`. Não escreve segredos, não altera o cron, não mexe na Evolution e não processa a fila. Não utilizar o instalador geral para esta atualização, pois ele possui etapas de instalação que redefinem flags de envio.

A credencial fica em memória e nunca é incluída no relatório. Uma falha com resultado incerto deve ser inspecionada antes de repetir a publicação. O plano não utiliza credenciais nem faz rede.

## Verificação

Os testes locais usam banco descartável e interceptação das APIs no navegador. Incluem isolamento por empresa, RLS, contexto de resposta, reação, idempotência, janela de atendimento, armazenamento privado, formatos/limites de arquivo, mobile sem rolagem horizontal, persistência de rascunhos, erro de envio, permissão de microfone negada e gravação real em MP3 com fonte de teste silenciosa.

Nenhuma mensagem real foi enviada para validar esta mudança. A validação ponta a ponta contra Meta/Storage em produção continua pendente da publicação administrativa e de teste autorizado para um destinatário específico.

## Histórico das campanhas e filtro de respostas

A caixa de entrada abre em **Com resposta**, usando `last_customer_message_at` preenchido por uma mensagem recebida. Confirmação de entrega/leitura de um disparo não conta como resposta. **Todas / disparos** inclui os contatos ainda sem resposta. A escolha é preservada neste navegador por empresa; filtros de situação, responsável, número e busca continuam funcionando em conjunto. A chegada de uma resposta faz a conversa aparecer pela atualização em tempo real ou periódica existente. Nenhum registro é excluído ou arquivado ao trocar de visão.

As mensagens antigas de campanha guardam referências ao template e à campanha. O chat recupera o corpo, as variáveis numéricas, o cabeçalho, o rodapé, os rótulos e links dos botões desses registros. A imagem da campanha usa a referência `HEADER_MEDIA_ASSET` e um download autenticado do bucket privado já existente, sem preparar mídia nem chamar envio. URLs Blob locais são liberadas ao sair. Essa visualização não depende da migration 24 nem das novas funções de anexos.

Limite do histórico antigo: não existe cópia imutável do payload completo em cada mensagem de campanha. A identificação “conteúdo da campanha” explica essa origem; alterações posteriores do template/campanha podem afetar a reconstrução. Campos ou imagem ausentes mostram indisponibilidade, sem preencher dados fictícios. Botões de resposta rápida são exibidos como rótulos; abrir o histórico não envia respostas.

Atualização da autorização administrativa: o token renovado é aceito pela API, mas a sessão SQL é `supabase_read_only_user`, sem INSERT nem CREATE, mesmo com a solicitação de execução em modo de escrita. A atualização do chat permanece sem aplicar. O instalador agora identifica essa limitação antes de acessar o Vault ou aplicar DDL e pede Database / SQL em Read and write. A publicação de worker e operations também requer Edge Functions em Read and write no mesmo projeto. Nenhuma fila foi processada para verificar essa autorização.

## Respostas manuais sem aguardar o cron

A inspeção remota encontrou o agendador em `* * * * *` e o worker existente processa somente duas respostas por rodada. Havia oito respostas humanas pendentes, a mais antiga há aproximadamente cinco minutos. Esse desenho causa espera na entrega mesmo com a mensagem já salva.

A migration `202612280025_immediate_human_replies.sql` adiciona uma reserva exclusiva por mensagem humana, acessível somente ao serviço. `operations` oferece `chat.dispatch`: após autenticar a sessão, tenta enviar apenas o UUID que o usuário acabou de registrar, sem invocar o worker geral, campanhas ou IA. Revalida empresa, responsável, controle/versão, janela, descadastro e número. O envio usa a mesma confirmação/reserva e a mesma finalização existentes; resultado de transporte incerto não é repetido. Duas chamadas simultâneas não reservam a mesma mensagem duas vezes. A ordenação é preservada dentro da conversa, com o cron como contingência.

O navegador só utiliza esse caminho quando o backend informa `chat_dispatch_version: 1`. A mensagem aparece como pendente imediatamente após o banco confirmar o cadastro; nunca é apresentada como enviada sem confirmação. A próxima digitação é liberada sem esperar a API da Meta. Os pedidos imediatos do mesmo navegador/conversa são sequenciados. Falha na confirmação não cria nem reenvia outra mensagem.

O comando `npm run supabase:chat -- --apply` agora aplica as migrations 24 e 25 pendentes e publica as funções sem alterar flags ou processar filas. A ativação remota do caminho imediato continua bloqueada pela permissão somente leitura do token atual. A velocidade final de entrega continua dependendo da rede e da Meta; o objetivo é remover a espera artificial pelo agendador, sem prometer prazo de entrega do provedor.

Os testes interceptam a Meta, usam PostgreSQL descartável e incluem concorrência real com duas sessões, alvo exato, ordenação, janela, controle, bloqueio de navegador na reserva, repetição, erro de rede, rejeição da Meta e disponibilidade do campo para a próxima digitação. Nenhum envio real foi feito para validar essa correção.
