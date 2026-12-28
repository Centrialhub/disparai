# Evolution 2.3.7 no DisparAI

A instalação em `https://whatsapppro-evolution-api.5mkeje.easypanel.host` respondeu HTTP 200 à consulta pública GET `/`, com versão 2.3.7. O contrato foi revisado na tag oficial 2.3.7; não exige atualizar a Evolution.

## Proteções e funcionamento

- O teste exige sessão, permissão de administrador da empresa, URL HTTPS autorizada, DNS público e versão exata.
- A chave vai pelo formulário protegido ao backend e é armazenada com AES-GCM somente depois de GET autenticado por nome de instância. Não fica em localStorage nem em tabelas públicas.
- A configuração e a sincronização consultam somente GET `/` e GET `/instance/fetchInstances?instanceName=...`. Nenhuma configuração de webhook, sessão ou instância é alterada.
- O retorno é reduzido a metadados permitidos. Tokens e objetos de integrações aninhadas nunca são devolvidos ao navegador ou gravados na tabela de conexões.
- Apenas `WHATSAPP-BUSINESS` pode ser importada. O estado “Connected” no Manager não comprova o tipo oficial. Instâncias Baileys são ignoradas com aviso.
- `number` representa Phone Number ID; não é apresentado como telefone. Ausência de businessId não apaga uma WABA já verificada localmente. A configuração Meta ainda exige verificar a relação WABA/número na Graph API.
- `EVOLUTION_READ_ONLY=true` bloqueia criação no backend. Ausência da opção também bloqueia. O botão correspondente permanece desabilitado.

## Configuração protegida

Entre no DisparAI e crie/selecione sua empresa em Configurações. Em Meus números → Configurar Evolution, confira a URL preenchida, cole `AUTHENTICATION_API_KEY` no campo API Key e informe somente os nomes técnicos das instâncias autorizadas. Testar e salvar faz consultas autenticadas; Sincronizar importa os metadados oficiais para o DisparAI. A API key também pode ser restrita a uma instância, conforme as permissões da instalação.

A chave não foi fornecida ao ambiente até esta revisão. Portanto, a validação real de autenticação e do tipo das instâncias depende desse preenchimento. Não confundir a versão pública verificada com uma autenticação já concluída. Zero instâncias existentes foram alteradas e nenhum envio foi realizado.

## Publicação limitada

`node --use-env-proxy scripts/configure-evolution-connection.mjs` mostra o plano. `--apply` verifica o projeto DISPARAI independente e a versão pública, configura somente origem/versão/modo de leitura e publica gateway/operations. Não modifica a Evolution, o banco, chaves Meta, chave de criptografia, cron, worker ou a trava de envios.

Os testes automatizados cobrem versão divergente, filtro oficial, isolamento do nome, omissão de segredos, leitura somente, rejeição de chave antes da persistência, criação bloqueada e formulário protegido. Os testes de provedor usam respostas controladas, sem disparos ou alteração de instâncias reais.

## Verificação desta entrega

Lint, typecheck e build aprovados. Passaram 35 testes unitários, 23 testes Edge, 19 testes de provisionamento/configuração e 18 testes Playwright. Gateway e operations publicados como versão 15. Verificação remota: gateway sem sessão retorna 401; worker saudável e `outbound_enabled=false`. A consulta administrativa de contagem encontrou zero empresas, zero conexões e zero credenciais Evolution cadastradas. É necessário criar a empresa e salvar a chave pelo formulário antes de afirmar conexão autenticada com uma instância real.
