# Evolution 2.3.7 no Dispare360°

A instalação em `https://whatsapppro-evolution-api.5mkeje.easypanel.host` respondeu HTTP 200 à consulta pública GET `/`, com versão 2.3.7. O contrato foi revisado na tag oficial 2.3.7; não exige atualizar a Evolution.

## Proteções e funcionamento

- O teste exige sessão, permissão de administrador da empresa, URL HTTPS autorizada, DNS público e versão exata.
- A chave é provisionada exclusivamente pelo backend e armazenada com AES-GCM. Não passa pelo navegador, não fica em localStorage nem em tabelas públicas. O teste autenticado é uma operação separada do armazenamento.
- A configuração e a sincronização consultam somente GET `/` e GET `/instance/fetchInstances?instanceName=...`. Nenhuma configuração de webhook, sessão ou instância é alterada.
- O retorno é reduzido a metadados permitidos. Tokens e objetos de integrações aninhadas nunca são devolvidos ao navegador ou gravados na tabela de conexões.
- Apenas `WHATSAPP-BUSINESS` pode ser importada. O estado “Connected” no Manager não comprova o tipo oficial. Instâncias Baileys são ignoradas com aviso.
- `number` representa Phone Number ID; não é apresentado como telefone. Ausência de businessId não apaga uma WABA já verificada localmente. A configuração Meta ainda exige verificar a relação WABA/número na Graph API.
- `EVOLUTION_READ_ONLY=true` bloqueia criação no backend. Ausência da opção também bloqueia. O botão correspondente permanece desabilitado.

## Configuração protegida

O administrador deve provisionar a chave e os nomes autorizados por empresa conforme [Credenciais no backend](BACKEND-CREDENTIALS.md). No painel, Testar Evolution faz consultas autenticadas e Sincronizar importa os metadados oficiais. Não há formulário de chave. A API key pode ser restrita a uma instância, conforme as permissões da instalação.

A autenticação real depende desse provisionamento. A versão pública verificada não significa que a chave já esteja cadastrada. Nenhuma instância existente foi alterada nem houve envio nesta revisão.

## Publicação limitada

`node --use-env-proxy scripts/configure-evolution-connection.mjs` mostra o plano. `--apply` verifica o projeto DISPARAI independente e a versão pública, configura somente origem/versão/modo de leitura e publica gateway/operations/integration-admin. Também instala o token administrativo dedicado no Vault/Edge se ausente. Não modifica a Evolution, dados do produto, chaves Meta, chave de criptografia, cron, worker ou a trava de envios.

Os testes automatizados cobrem versão divergente, filtro oficial, isolamento do nome, omissão de segredos, leitura somente, rejeição de chave antes da persistência, criação bloqueada e painel sem campos secretos. Os testes de provedor usam respostas controladas, sem disparos ou alteração de instâncias reais.

## Verificação desta entrega

Lint, typecheck e build aprovados. Passaram 35 testes unitários, 23 testes Edge, 19 testes de provisionamento/configuração e 18 testes Playwright. Gateway e operations publicados como versão 15. Verificação remota: gateway sem sessão retorna 401; worker saudável e `outbound_enabled=false`. A consulta administrativa de contagem encontrou zero empresas, zero conexões e zero credenciais Evolution cadastradas. É necessário criar a empresa e provisionar a chave pelo backend antes de afirmar conexão autenticada com uma instância real.
