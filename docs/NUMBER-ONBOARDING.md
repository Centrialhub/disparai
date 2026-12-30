# Cadastro de números na própria página

A página Meus números deixava os botões bloqueados quando não havia empresa selecionada e encaminhava o usuário para Configurações. Agora a página permite criar a empresa sem sair do fluxo. Ao iniciar Conectar Meta Cloud, o foco vai para o nome da empresa; depois da criação e seleção, o formulário do número abre automaticamente.

O formulário recebe apenas nome, WABA ID e Phone Number ID. Salvar cadastro persiste o registro como Aguardando validação e não exige token Meta já provisionado. Validar e salvar continua sendo uma operação separada: consulta as credenciais por empresa/número no backend e valida a relação na Meta. Falhas aparecem dentro do formulário e preservam os identificadores. Os valores também aparecem no cartão após atualizar a página.

## Banco e isolamento

A migration `202612280012_number_onboarding.sql` acrescenta `connections.pending_phone_number_id`. Um cadastro pendente mantém `phone_number_id` nulo, evitando reservar uma identidade global que ainda não foi validada ou receber eventos destinados ao número real de outra empresa. O campo pendente exige provider Meta, estado unverified e ausência da identidade validada; permanece sujeito ao RLS da tabela.

O backend `meta.draft` exige administrador da empresa, não lê nem grava credenciais, não consulta provedores e não envia mensagens. Repetir o cadastro não duplica o registro. Editar o nome altera apenas esse campo; não rebaixa uma conexão validada durante uma atualização concorrente. Uma WABA divergente é rejeitada. A validação Meta bem-sucedida move a identidade para `phone_number_id`, limpa o campo pendente e preserva o ID da conexão.

## Ativação e webhooks

Salvar um cadastro não registra o número na Meta, não comprova o webhook e não autoriza disparos. O estado Aguardando validação é real e persistente. Credenciais de provedores continuam exclusivamente no backend. Depois do provisionamento e da validação Meta, ainda é necessário configurar e verificar o webhook de retorno dedicado ao Dispare360°. Os callbacks da CentrialHub e as instâncias Evolution existentes não são modificados.

## Verificação

Passaram lint, typecheck, build, 35 testes unitários, 27 testes Edge, 21 testes de configuração, 19 testes Playwright e 40 verificações em PostgreSQL 17 descartável. O fluxo de cadastro foi reexecutado em viewport de 390px, incluindo criação da empresa, abertura automática do formulário, persistência após recarregar e preservação dos dados quando falta credencial para validar. Os testes de banco verificam que um cadastro pendente não reserva o número de outra empresa nem pode contornar a identidade global validada. Nenhum teste de provedor realizou envios reais.

## Retornos que chegam antes da confirmação do envio

A migration `202612280013_delivery_receipts.sql` reconcilia retornos Meta já persistidos quando o identificador externo é associado à mensagem. Assim, uma confirmação de envio tardia preserva as situações entregue/lida já confirmadas pelo provedor. A consulta é limitada à mesma empresa e ao mesmo identificador de mensagem, com índice GIN para localizar os retornos. A correção não envia, reenvia ou ativa campanhas. A suíte PostgreSQL passou com 43 verificações, incluindo retorno antecipado, preservação de leitura e isolamento entre empresas.
