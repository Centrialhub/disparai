import { useLocation } from "react-router-dom";
import {
  Bot,
  BookOpen,
  MessagesSquare,
  BarChart3,
  Workflow,
  ShieldCheck,
} from "lucide-react";
import { Empty, PageHead, Panel, Badge } from "../components/common";
const modules: Record<
  string,
  {
    title: string;
    description: string;
    phase: string;
    icon: typeof Bot;
    features: string[];
  }
> = {
  "/conversas": {
    title: "Conversas",
    description: "Um só lugar para cada relacionamento.",
    phase: "Fase 2",
    icon: MessagesSquare,
    features: [
      "Inbox em tempo real com três colunas",
      "Histórico e status de mensagens oficiais",
      "Controle humano e transferência de atendimento",
    ],
  },
  "/agentes": {
    title: "Agentes de IA",
    description: "Inteligência com contexto, personalidade e limites claros.",
    phase: "Fase 3",
    icon: Bot,
    features: [
      "Configuração guiada por perguntas",
      "Regras de atendimento e transferência humana",
      "Ambiente de testes antes da publicação",
    ],
  },
  "/conhecimento": {
    title: "Base de conhecimento",
    description: "O conhecimento da sua empresa, na conversa certa.",
    phase: "Fase 3",
    icon: BookOpen,
    features: [
      "Documentos e conteúdos por categoria",
      "Busca contextual com informações confirmadas",
      "Processamento seguro em armazenamento privado",
    ],
  },
  "/relatorios": {
    title: "Relatórios",
    description: "Decisões melhores começam com dados confiáveis.",
    phase: "Fase 2",
    icon: BarChart3,
    features: [
      "Entregas, leituras e respostas via webhooks reais",
      "Desempenho por campanha e número oficial",
      "Indicadores sem dados simulados",
    ],
  },
  "/automacoes": {
    title: "Automações",
    description: "Pequenas regras. Grandes possibilidades.",
    phase: "Fase 4",
    icon: Workflow,
    features: [
      "Gatilhos por mensagem, campanha e palavra-chave",
      "Atribuição de atendentes e etiquetas",
      "Regras com permissões e auditoria",
    ],
  },
};
export function Upcoming() {
  const { pathname } = useLocation();
  const m = modules[pathname] ?? modules["/agentes"];
  return (
    <>
      <PageHead
        eyebrow="EVOLUÇÃO DO DISPARAI"
        title={m.title}
        description={m.description}
      />
      <Panel title="Em desenvolvimento" action={<Badge>{m.phase}</Badge>}>
        <Empty
          title="Estamos construindo a próxima etapa"
          description="Esta área ainda não está habilitada. O desenvolvimento atual está concentrado na base funcional da Fase 1."
          icon={<m.icon size={28} />}
        />
        <div className="upcoming-features">
          {m.features.map((f) => (
            <div key={f}>
              <ShieldCheck size={18} />
              {f}
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
