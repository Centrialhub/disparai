# Dispare360°

**Disparou. Respondeu. Vendeu.**

Plataforma de disparos inteligentes e atendimento com inteligência artificial.

Plataforma React, TypeScript e Vite com Supabase independente, campanhas oficiais, fila persistente, webhook Meta, Inbox e agentes OpenAI. O layout original foi preservado na auditoria técnica e funcional.

Aplicação: https://disparai-iota.vercel.app/

**Envios reais permanecem bloqueados no backend durante a configuração e a auditoria.** Credenciais não ficam no frontend. Não utiliza n8n, QR Code ou importação de grupos por mecanismos não oficiais.

```bash
npm ci
cp .env.example .env.local
npm run dev
npm run check
npm run test:e2e
npm run test:edge
npm run test:db
```

Configure as variáveis públicas para desenvolvimento. O build de produção desta instalação consegue carregar apenas URL e chave publicável do Supabase pela função `public-config`, sem chave administrativa no Git.

- [Identidade oficial e regras de marca](docs/BRAND.md)
- [Auditoria e correções por módulo](docs/AUDITORIA.md)
- [Instalação e publicação atual](docs/DEPLOYMENT.md)
- [Configuração das integrações](docs/INTEGRATIONS.md)
- [Credenciais exclusivamente no backend](docs/BACKEND-CREDENTIALS.md)
- [Cadastro de empresa e números oficiais](docs/NUMBER-ONBOARDING.md)
- [Validação e testes](docs/VALIDATION.md)
- [Pendências de implementação](docs/ROADMAP.md)
- [Fontes oficiais consultadas](docs/SOURCES.md)

O sistema não deve ser descrito como homologado para produção antes da configuração dos provedores e de testes reais autorizados. As suítes automatizadas não enviam mensagens. Testes reais exigem autorização específica e ficam registrados separadamente; não liberam disparos gerais. A CentrialHub e as instâncias Evolution existentes são preservadas.
