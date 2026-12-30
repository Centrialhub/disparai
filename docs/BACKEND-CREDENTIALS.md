# Credenciais exclusivamente no backend

O painel não cadastra nem recebe API Key Evolution, Access Token Meta, App Secret, Verify Token ou chave OpenAI. Somente identificadores e metadados podem ser enviados pelos formulários de números. Sessão do usuário e chave pública do Supabase continuam necessários no navegador e são protegidos por Auth e RLS; não são credenciais dos provedores.

## Administração

A função `integration-admin` aceita apenas POST servidor a servidor com um token administrativo dedicado, mantido nos segredos Edge e no Vault privado. Rejeita qualquer header Origin e não habilita CORS. JWTs de usuários, inclusive administradores da empresa, não autorizam o provisionamento. A autorização decisiva é o token administrativo, não a ausência do Origin.

O script `scripts/provision-integrations.mjs` usa o token administrativo privado do ambiente para conferir o projeto DISPARAI independente e obter o token dedicado de provisionamento no Vault privado pela Management API. O token fica somente na memória desse processo e é enviado exclusivamente à função administrativa do mesmo projeto. O script nunca o imprime. Não use esse script no frontend, em variável VITE ou em logs públicos.

A função verifica a existência da empresa explícita, valida o esquema e grava o valor criptografado por AES-GCM em `private.integration_credentials`, usando a chave já existente. A auditoria registra somente empresa, operação e provedor. Não há criação de empresas, alteração de instâncias, registro de webhooks externos ou disparos nesse processo. Credenciais já cadastradas continuam válidas; o provisionamento substitui apenas a integração solicitada daquela empresa.

## Uso no servidor

Cadastre os valores no gerenciador privado de ambiente, sem colar no chat, no terminal, em argumentos ou em commits. A lista de nomes está no `.env.example`, sem valores. O CLI lê somente as variáveis correspondentes ao provedor escolhido:

| Provedor    | Variáveis privadas do processo de provisionamento                                                                                |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| evolution   | `DISPARAI_EVOLUTION_URL`, `DISPARAI_EVOLUTION_API_KEY`, `DISPARAI_EVOLUTION_INSTANCE_NAMES` (nomes exatos separados por vírgula) |
| meta-number | `DISPARAI_META_ACCESS_TOKEN`, `DISPARAI_META_PHONE_NUMBER_ID`, `DISPARAI_META_WABA_ID`                                           |
| meta-app    | `DISPARAI_META_APP_SECRET`, `DISPARAI_META_VERIFY_TOKEN`, `DISPARAI_META_GRAPH_VERSION`                                          |
| openai      | `DISPARAI_OPENAI_API_KEY`                                                                                                        |

A URL Evolution deve corresponder à allowlist do backend. A versão exata e o bloqueio de envio são mantidos; o provisionamento não os altera.

Exemplo sem valores secretos na linha de comando:

```bash
# Plano sem rede, sem ler chaves de provedores:
npm run integrations:provision -- --organization UUID_DA_EMPRESA --provider evolution
# Cadastro administrativo, após configurar valores no ambiente privado:
npm run integrations:provision -- --organization UUID_DA_EMPRESA --provider evolution --apply
```

Repita com `meta-number`, `meta-app` ou `openai` conforme necessário. Não use o ID do projeto Supabase como ID da empresa. Obtenha o UUID da empresa cadastrada no Dispare360°. Não há empresa padrão implícita.

O resultado `stored:true, validated:false` informa armazenamento, sem fingir validação com o provedor. No painel, Testar Evolution verifica versão e autenticação por GET das instâncias previamente autorizadas. Sincronizar importa somente WHATSAPP-BUSINESS. [Meus números](NUMBER-ONBOARDING.md) permite criar a empresa e salvar o cadastro pendente com nome, WABA ID e Phone Number ID; o backend encontra a credencial correspondente por empresa/número e verifica a relação na Graph API antes de vincular uma conexão. Uma WABA divergente é rejeitada antes de consultar a Meta.

## Compatibilidade e publicação

Os endpoints antigos `evolution.configure`, `evolution.create`, `meta.app.configure` e `openai.configure` rejeitam o fluxo de navegador. Os endpoints operacionais não aceitam campos de credenciais. Versões antigas da interface não contornam a restrição.

Publique `integration-admin`, `gateway` e `operations` conjuntamente; a configuração JWT da plataforma permanece desativada porque os handlers validam sua autorização específica. Nunca omita essas verificações no código.

A publicação direcionada cria o token dedicado somente se ausente, preserva tokens já cadastrados e exige correspondência com o Vault. O token do worker e o bloqueio de envios não são alterados. Não há leitura de chaves de serviço pelo script de provisionamento.

## Validação da entrega

Passaram lint, typecheck, build, 35 testes unitários, 26 testes Edge, 21 testes de configuração e 18 testes Playwright. Gateway e operations foram publicados na versão 18 e integration-admin na versão 3. Na verificação remota, o endpoint administrativo retornou 401 sem credencial ou com token de usuário, 403 para origem de navegador e 400 para chamada de backend autenticada com corpo propositalmente inválido; nenhum dado foi persistido nesse teste. O worker permaneceu saudável com envios bloqueados. A autenticação real de Evolution/Meta continua condicionada ao cadastro das credenciais verdadeiras; fixtures dos testes não são apresentadas como conexões reais.
