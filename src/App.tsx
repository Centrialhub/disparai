import { BRAND, applyPageBrand } from "./lib/brand";
import { ProductLoading } from "./components/ProductLoading";
import { BrandLogo } from "./components/BrandLogo";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  NavLink,
  Route,
  Routes,
  useLocation,
  Link,
  Navigate,
} from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import {
  LayoutDashboard,
  MessagesSquare,
  Send,
  Bot,
  BookOpen,
  Users,
  FileCheck2,
  Radio,
  BarChart3,
  PlugZap,
  Settings,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  LogOut,
  ArrowUpRight,
  Menu,
  X,
  ShieldCheck,
  Workflow,
  Search,
} from "lucide-react";
import { Button } from "./components/ui/button";
import { Loading } from "./components/common";
import { configured, supabase } from "./lib/supabase";
import { notifyError } from "./lib/data";
import { Auth, ResetPassword } from "./pages/Auth";
const Dashboard = lazy(() =>
  import("./pages/Dashboard").then((m) => ({ default: m.Dashboard })),
);
const Contacts = lazy(() =>
  import("./pages/Contacts").then((m) => ({ default: m.Contacts })),
);
const Campaigns = lazy(() =>
  import("./pages/Campaigns").then((m) => ({ default: m.Campaigns })),
);
const CampaignWizard = lazy(() =>
  import("./pages/Campaigns").then((m) => ({ default: m.CampaignWizard })),
);
const Connections = lazy(() =>
  import("./pages/Connections").then((m) => ({ default: m.Connections })),
);
const Templates = lazy(() =>
  import("./pages/Templates").then((m) => ({ default: m.Templates })),
);
const SettingsPage = lazy(() =>
  import("./pages/Settings").then((m) => ({ default: m.Settings })),
);
const Inbox = lazy(() =>
  import("./pages/Inbox").then((m) => ({ default: m.Inbox })),
);
const Agents = lazy(() =>
  import("./pages/Agents").then((m) => ({ default: m.Agents })),
);
const Knowledge = lazy(() =>
  import("./pages/Knowledge").then((m) => ({ default: m.Knowledge })),
);
const Reports = lazy(() =>
  import("./pages/Reports").then((m) => ({ default: m.Reports })),
);
const Automations = lazy(() =>
  import("./pages/Automations").then((m) => ({ default: m.Automations })),
);
const nav: {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  group?: string;
}[] = [
  { to: "/", label: "Visão geral", icon: LayoutDashboard },
  { to: "/conversas", label: "Conversas", icon: MessagesSquare },
  { to: "/campanhas", label: "Campanhas", icon: Send },
  { to: "/agentes", label: "Agentes de IA", icon: Bot },
  {
    to: "/conhecimento",
    label: "Base de conhecimento",
    icon: BookOpen,
  },
  { to: "/contatos", label: "Contatos", icon: Users },
  { to: "/templates", label: "Templates", icon: FileCheck2 },
  { to: "/numeros", label: "Meus números", icon: Radio },
  { to: "/relatorios", label: "Relatórios", icon: BarChart3 },
  { to: "/automacoes", label: "Automações", icon: Workflow },
  { to: "/integracoes", label: "Integrações", icon: PlugZap },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
];
const navGroups = [
  { title: "VISÃO E RESULTADOS", paths: ["/", "/relatorios"] },
  {
    title: "CAMPANHAS E AUDIÊNCIA",
    paths: ["/campanhas", "/contatos", "/templates"],
  },
  {
    title: "ATENDIMENTO E IA",
    paths: ["/conversas", "/agentes", "/conhecimento"],
  },
  {
    title: "GESTÃO DA OPERAÇÃO",
    paths: ["/numeros", "/automacoes", "/integracoes", "/configuracoes"],
  },
];
export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(configured);
  const [orgs, setOrgs] = useState<{ id: string; name: string }[]>([]);
  const [org, setOrg] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dark, setDark] = useState(
    () => localStorage.getItem("disparai-theme") === "dark",
  );
  const [globalSearch, setGlobalSearch] = useState("");
  const location = useLocation();
  useEffect(() => {
    if (configured && !session && location.pathname !== "/recuperar-senha")
      return;
    const page =
      location.pathname === "/recuperar-senha"
        ? "Nova senha"
        : location.pathname === "/campanhas/nova"
          ? "Nova campanha"
          : nav.find((n) => n.to === location.pathname)?.label;
    applyPageBrand(page);
  }, [location.pathname, session]);
  const authUser = useRef<string | null>(null);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("disparai-theme", dark ? "dark" : "light");
  }, [dark]);
  useEffect(() => {
    if (!supabase) return;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        authUser.current = data.session?.user.id ?? null;
        setSession(data.session);
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
        notifyError(
          new Error(
            "Não foi possível verificar sua sessão. Tente entrar novamente.",
          ),
        );
      });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, s) => {
      if (authUser.current !== (s?.user.id ?? null)) {
        setOrgs([]);
        setOrg(null);
        authUser.current = s?.user.id ?? null;
      }
      setSession(s);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);
  const loadOrgs = useCallback(
    async (preferred?: string) => {
      if (!supabase || !session) {
        setOrgs([]);
        setOrg(null);
        return;
      }
      const { data, error } = await supabase
        .from("organizations")
        .select("id,name")
        .order("created_at");
      if (error) {
        notifyError(
          new Error(
            "Não foi possível carregar suas empresas. Verifique se as migrations foram aplicadas.",
          ),
        );
        return;
      }
      setOrgs(data ?? []);
      setOrg((current) => {
        const saved =
          preferred ??
          current ??
          localStorage.getItem("disparai-org:" + session.user.id);
        const next = data?.some((o) => o.id === saved)
          ? saved
          : (data?.[0]?.id ?? null);
        if (next) localStorage.setItem("disparai-org:" + session.user.id, next);
        return next;
      });
    },
    [session],
  );
  useEffect(() => {
    void loadOrgs();
  }, [loadOrgs]);
  useEffect(() => {
    setMobile(false);
    setGlobalSearch("");
  }, [location.pathname]);
  if (loading) return <ProductLoading />;
  if (location.pathname === "/recuperar-senha") return <ResetPassword />;
  if (configured && !session) return <Auth />;
  const current = nav.find((n) =>
    n.to === "/"
      ? location.pathname === "/"
      : location.pathname.startsWith(n.to),
  );
  return (
    <div
      className={
        "app " +
        (collapsed ? "sidebar-collapsed " : "") +
        (location.pathname === "/conversas"
          ? "chat-route " +
            (new URLSearchParams(location.search).has("conversa")
              ? "chat-conversation-open"
              : "")
          : "")
      }
    >
      <div
        className={"mobile-scrim " + (mobile ? "visible" : "")}
        onClick={() => setMobile(false)}
      />
      <aside className={"sidebar " + (mobile ? "mobile-open" : "")}>
        <Link
          to="/"
          className="brand"
          aria-label={`${BRAND.name} — Visão geral`}
        >
          <BrandLogo />
        </Link>
        <p className="brand-slogan">{BRAND.slogan}</p>
        <div className="workspace-selector">
          <span className="workspace-icon">
            {orgs
              .find((o) => o.id === org)
              ?.name.slice(0, 1)
              .toUpperCase() ?? "D"}
          </span>
          <span className="workspace-copy">
            <b>
              {orgs.find((o) => o.id === org)?.name ?? "Seu espaço de trabalho"}
            </b>
            <small>Ambiente da empresa</small>
          </span>
          {orgs.length > 1 ? (
            <select
              aria-label="Selecionar empresa"
              value={org ?? ""}
              onChange={(e) => {
                setOrg(e.target.value);
                if (session)
                  localStorage.setItem(
                    "disparai-org:" + session.user.id,
                    e.target.value,
                  );
              }}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          ) : (
            <ChevronDown size={14} />
          )}
        </div>
        <div className="sidebar-sections">
          {navGroups.map((group) => (
            <section className="nav-section" key={group.title}>
              <div className="nav-label">{group.title}</div>
              <nav aria-label={group.title}>
                {group.paths.map((path) => {
                  const n = nav.find((item) => item.to === path)!;
                  return (
                    <NavLink
                      to={n.to}
                      end={n.to === "/"}
                      key={n.to}
                      title={collapsed ? n.label : undefined}
                    >
                      <n.icon size={20} />
                      <span>{n.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
            </section>
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="official-card">
            <span>
              <ShieldCheck size={17} /> OFICIAL POR NATUREZA
            </span>
            <p>
              Mais confiança em
              <br />
              cada conversa.
            </p>
            <Link to="/numeros">
              Conhecer conexões <ArrowUpRight size={14} />
            </Link>
          </div>
          <button
            className="sidebar-collapse"
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <>
                <PanelLeftClose size={18} />
                <span>Recolher menu</span>
              </>
            )}
          </button>
          <div className="powered">
            uma solução{" "}
            <b>
              IntegraLabs<span>↗</span>
            </b>
          </div>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              aria-label="Abrir menu"
              onClick={() => setMobile(!mobile)}
            >
              {mobile ? <X size={21} /> : <Menu size={21} />}
            </Button>
            <span className="breadcrumb">
              Workspace <span>/</span>{" "}
              <b>
                {current?.label ??
                  (location.pathname === "/configuracoes"
                    ? "Configurações"
                    : "Integrações")}
              </b>
            </span>
          </div>
          <div className="topbar-actions">
            <div className="global-search">
              <Search size={16} />
              <input
                aria-label="Buscar área"
                placeholder={`Buscar no ${BRAND.name}...`}
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
              />
              <kbd>⌕</kbd>
              {globalSearch && (
                <div className="search-results">
                  {nav
                    .filter((n) =>
                      n.label
                        .toLowerCase()
                        .includes(globalSearch.toLowerCase()),
                    )
                    .map((n) => (
                      <Link key={n.to} to={n.to}>
                        <n.icon size={16} />
                        {n.label}
                      </Link>
                    ))}
                  {!nav.some((n) =>
                    n.label.toLowerCase().includes(globalSearch.toLowerCase()),
                  ) && <span>Nenhuma área encontrada</span>}
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label={dark ? "Ativar tema claro" : "Ativar tema escuro"}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </Button>
            <div className="topbar-divider" />
            <Link to="/configuracoes" className="user-menu">
              <span className="avatar">
                {session?.user.email?.slice(0, 2).toUpperCase() ?? "D"}
              </span>
              <span>
                <b>
                  {String(
                    session?.user.user_metadata?.display_name ??
                      session?.user.email?.split("@")[0] ??
                      "Seu workspace",
                  )}
                </b>
                <small>
                  {configured ? "Minha conta" : "Configuração inicial"}
                </small>
              </span>
              <ChevronDown size={13} />
            </Link>
            {session && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Sair"
                onClick={async () => {
                  const result = await supabase?.auth.signOut();
                  if (result?.error)
                    notifyError(
                      new Error(
                        "Não foi possível sair da conta. Tente novamente.",
                      ),
                    );
                }}
              >
                <LogOut size={17} />
              </Button>
            )}
          </div>
        </header>
        {!configured && (
          <div className="setup-banner">
            <span>
              <span className="amber-dot" />
              Configuração inicial · Conecte seu novo Supabase para salvar e
              acessar dados reais.
            </span>
            <Link to="/configuracoes">
              Configurar ambiente <ArrowRightSmall />
            </Link>
          </div>
        )}
        {configured && !org && (
          <div className="setup-banner">
            <span>Crie sua primeira empresa para começar.</span>
            <Link to="/configuracoes">
              Criar empresa <ArrowRightSmall />
            </Link>
          </div>
        )}
        <main
          className={
            "content" +
            (location.pathname === "/conversas" ? " chat-content" : "")
          }
          key={org ?? "setup"}
        >
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<Dashboard org={org} />} />
              <Route path="/contatos" element={<Contacts org={org} />} />
              <Route path="/campanhas" element={<Campaigns org={org} />} />
              <Route
                path="/campanhas/nova"
                element={<CampaignWizard org={org} />}
              />
              <Route
                path="/numeros"
                element={
                  <Connections org={org} onOrganizationCreated={loadOrgs} />
                }
              />
              <Route
                path="/integracoes"
                element={
                  <Connections org={org} onOrganizationCreated={loadOrgs} />
                }
              />
              <Route path="/templates" element={<Templates org={org} />} />
              <Route
                path="/configuracoes"
                element={<SettingsPage org={org} onCreated={loadOrgs} />}
              />
              <Route path="/conversas" element={<Inbox org={org} />} />
              <Route path="/agentes" element={<Agents org={org} />} />
              <Route path="/conhecimento" element={<Knowledge org={org} />} />
              <Route path="/relatorios" element={<Reports org={org} />} />
              <Route path="/automacoes" element={<Automations org={org} />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
        <footer className="app-footer">
          <span>
            © {new Date().getFullYear()} {BRAND.name} · IntegraLabs
          </span>
          <span>
            <span className="green-dot" /> {BRAND.slogan}
          </span>
        </footer>
      </div>
    </div>
  );
}
function ArrowRightSmall() {
  return <ArrowUpRight size={13} />;
}
