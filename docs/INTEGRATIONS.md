# Integrações e segurança

## Superfície implementada

Todas as operações de integração são POSTs autenticados à Edge Function `gateway` com `action` e `organization_id`. O handler valida o JWT por `auth.getUser`, exige associação admin da empresa e valida o corpo com Zod. Não usa o organization_id como prova de autorização. Não aceita um user_id fornecido pelo cliente para essa verificação.

| Ação                | Provedor                                        | Efeito                                                                             |
| ------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------- |
| evolution.configure | GET `/`                                         | Testa versão e salva credencial cifrada                                            |
| evolution.sync      | GET `/instance/fetchInstances?instanceName=...` | Consulta somente os nomes autorizados e persiste metadados oficiais                |
| evolution.create    | POST `/instance/create`                         | Cria nova instância WHATSAPP-BUSINESS após confirmação; recusa nomes já existentes |
| meta.configure      | GET `/{waba_id}/phone_numbers`                  | Confirma a relação número/conta e salva acesso cifrado                             |
| templates.sync      | GET `/{waba_id}/message_templates`              | Sincroniza todas as páginas, aplicando um snapshot transacional                    |
| templates.create    | POST `/{waba_id}/message_templates`             | Envia um novo template de texto para análise                                       |

Os contratos Evolution foram revisados no código-fonte oficial 2.4.0, commit registrado em SOURCES.md. Isso não comprova a versão instalada do proprietário. Outras versões são bloqueadas até validação do contrato correspondente. Nenhum endpoint Evolution foi inferido a partir de uma interface de terceiros.

O Graph usa exclusivamente `https://graph.facebook.com` com versão explícita no backend e IDs numéricos validados. Paginação utiliza somente o cursor codificado: URLs retornadas em `paging.next` nunca são acessadas diretamente. A sincronização admite até 20 páginas de 100 templates; se o limite for atingido, falha sem substituir o snapshot anterior. A operação não simula aprovação. Um template removido da Meta torna-se UNAVAILABLE localmente.

Não há chamadas a `/messages`, APIs não oficiais, coleta de grupos ou n8n. O cadastro oficial usa integration WHATSAPP-BUSINESS, token Meta, Phone Number ID em `number`, WABA ID em `businessId` e qrcode=false, conforme o contrato consultado. A resposta completa da Evolution nunca é devolvida ao navegador porque pode conter tokens.

## Credenciais

API keys e tokens são mantidos apenas em memória durante o formulário e transmitidos por HTTPS à função. São apagados do formulário ao fechar o diálogo. Não são retornados pelas consultas públicas, armazenados no localStorage ou adicionados ao bundle. A chave pública Supabase não é um segredo; todos os dados requerem Auth/RLS.

Os segredos são criptografados com AES-256-GCM, IV aleatório de 12 bytes por gravação e chave exclusiva do backend. `private.integration_credentials` não é schema exposto no PostgREST. Somente RPCs restritas ao service_role podem ler ou gravar o ciphertext. A chave mestra não fica no banco. Rotação requer uma operação administrativa de recifragem antes da troca definitiva; ainda não há assistente automático de rotação.

O backend não registra corpos de requisições, credenciais ou respostas brutas em logs. Erros ao usuário são sanitizados. Configure retenção e acesso aos logs da plataforma conforme LGPD.

## Destinos externos e SSRF

A URL submetida precisa ser a origem HTTPS exata previamente autorizada em EVOLUTION_ALLOWED_ORIGIN pelo operador do backend. São rejeitados credenciais na URL, caminhos, query, fragmento, portas alternativas, localhost, IPs literais e nomes internos. O DNS precisa resolver exclusivamente para endereços públicos. Fetch não segue redirecionamentos. O código não é um proxy de URLs arbitrárias.

A origem autorizada deve ser um domínio confiável sob controle do responsável. A aplicação não oferece um resolvedor com pinagem de IP/TLS: para um cenário com DNS hostil ou domínios controlados por terceiros, é necessário um proxy de saída com resolução/pinagem e bloqueio de redes privadas antes de permitir esse domínio. Não altere a allowlist para um host não confiável.

## Isolamento e permissões

Todas as tabelas de negócio contêm organization_id e têm RLS ativada. Foreign keys compostas incluem organization_id, impedindo referenciar um contato, template ou agente de outra empresa. `has_role` é uma função SECURITY DEFINER com search_path vazio, retorna somente um booleano e consulta uma associação mantida exclusivamente pelo backend/operador.

A service_role ultrapassa RLS, por isso a Edge Function verifica a associação admin antes de toda operação e inclui organization_id nas consultas. Credenciais são armazenadas separadamente por empresa e conexão. Superadministradores de plataforma são definidos em schema privado; para integrações, também precisam de vínculo admin explícito com a empresa, evitando acesso implícito a todos os provedores.

Atendentes podem ler registros da empresa; não podem gerenciar a base de campanhas nem credenciais. Supervisores gerenciam contatos e campanhas. Administradores gerenciam integrações e podem excluir dados pessoais. O cliente não pode alterar aprovação de template, status de envio, associação de membros ou logs de auditoria.

## Consentimento e LGPD

Cadastro/importação nunca implica consentimento. `record_consent` exige origem, evidência, data e usuário autenticado; rejeita data futura. A evidência deve apontar para uma autorização verificável: o sistema registra o que o operador declara, sem afirmar ter validado juridicamente a origem.

`prepare_campaign` bloqueia a campanha e os contatos, valida conexão, template e autorização ativa e exclui opt-outs. Enfileira com chave única campanha/contato e não realiza disparos. `opt_out` bloqueia o contato, revoga consentimentos ativos e cancela itens pendentes. Reconsentimento de um contato descadastrado exige um fluxo específico ainda não implementado; o cliente não o reativa implicitamente.

`erase_contact` exige admin, bloqueia envios leased/uncertain e remove os vínculos/históricos associados por cascata. A auditoria retém IDs e ações, sem copiar dados cadastrais. Nesta fase não existem documentos de contato, arquivos de mensagens recebidas ou payloads reais de webhook. Quando forem implementados, o processo de eliminação deverá também remover mídia associada, conteúdo de webhooks e dados em backups conforme a política de retenção. A exportação atual cobre campos cadastrais; o pacote completo de histórico de atendimento será implementado com o Inbox.

## Webhooks e despacho — Fase 2

**Não há endpoint de webhook público nem worker de envio implementado nesta entrega.** Não configure webhooks para um endpoint fictício. A tabela webhook_events e a unicidade por empresa/provedor/evento preparam a idempotência, mas não constituem validação da assinatura Meta.

Antes de habilitar o despacho, implementar e testar:

1. Challenge de verificação e autenticação HMAC do corpo bruto com app secret Meta. Evolution deve usar mecanismo de autenticidade documentado na versão instalada; usar rota nova por empresa sem sobrescrever a configuração existente.
2. Identificação de empresa a partir do número/conta registrada no backend, nunca a partir de um organization_id arbitrário do remetente.
3. Persistência idempotente do evento antes do processamento e atualização monotônica de status por mensagem.
4. Claim de pequenos lotes com FOR UPDATE SKIP LOCKED, leases, limites de concorrência e respeito a pausa/cancelamento.
5. Nova verificação de consentimento, opt-out, status da campanha e template imediatamente antes de enviar.
6. Resultados ambíguos marcados uncertain, sem reenvio automático. Reconciliação com o provedor antes de decidir qualquer nova tentativa.
7. Janela Meta de 24h e templates aprovados fora dela, limites e políticas oficiais.

## IA e transferência — Fase 3

O banco já oferece take_conversation com compare-and-swap de control_version. Duas sessões concorrentes não assumem a mesma versão; a transferência humana muda control para human e incrementa a versão. O cliente não pode atribuir control=ai por essa RPC.

Isso é uma proteção de estado preparada para o motor, não um motor de IA implementado. Antes de enviar respostas, a Fase 3 deverá adquirir um bloqueio/lease por conversa, recuperar contexto com separação de instruções e conteúdo não confiável e verificar novamente control, control_version, consentimento, limites e janela antes do envio. Deve coordenar a transferência humana com mensagens já em trânsito e nunca prometer cancelar uma chamada externa já iniciada.
