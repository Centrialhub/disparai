import { BRAND, applyPageBrand } from "../lib/brand";
import { BrandLogo } from "../components/BrandLogo";
import { useEffect, useState } from "react";
import { ArrowRight, ShieldCheck, Sparkles } from "lucide-react";
import { supabase } from "../lib/supabase";
import { notifyError } from "../lib/data";
import { Field, Submit, formValues } from "../components/common";
import { Button } from "../components/ui/button";
import { toast } from "sonner";
export function Auth() {
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    applyPageBrand(
      mode === "signup"
        ? "Criar conta"
        : mode === "reset"
          ? "Recuperar acesso"
          : "Entrar",
    );
  }, [mode]);
  return (
    <main className="auth-page">
      <div className="auth-story">
        <div className="brand">
          <BrandLogo />
        </div>
        <span className="pill">POR INTEGRALABS</span>
        <h1>{BRAND.slogan}</h1>
        <p>{BRAND.positioning}</p>
        <div className="auth-features">
          <span>
            <ShieldCheck size={18} /> WhatsApp oficial
          </span>
          <span>
            <Sparkles size={18} /> Relacionamento inteligente
          </span>
        </div>
        <div className="story-lines" />
      </div>
      <section className="auth-form">
        <span className="eyebrow">
          BEM-VINDO AO {BRAND.name.toLocaleUpperCase("pt-BR")}
        </span>
        <h2>
          {mode === "signup"
            ? "Crie seu acesso"
            : mode === "reset"
              ? "Recuperar acesso"
              : "Vamos começar?"}
        </h2>
        <p className="muted">
          {mode === "login"
            ? "Entre na sua conta para continuar."
            : "Utilize seu e-mail profissional."}
        </p>
        <form
          onSubmit={async (e) => {
            const v = formValues(e);
            setBusy(true);
            try {
              if (!supabase) return;
              const { error } =
                mode === "login"
                  ? await supabase.auth.signInWithPassword({
                      email: v.email,
                      password: v.password,
                    })
                  : mode === "signup"
                    ? await supabase.auth.signUp({
                        email: v.email,
                        password: v.password,
                        options: { emailRedirectTo: window.location.origin },
                      })
                    : await supabase.auth.resetPasswordForEmail(v.email, {
                        redirectTo: window.location.origin + "/recuperar-senha",
                      });
              if (error)
                throw new Error(
                  error.code === "email_not_confirmed"
                    ? "Confirme seu e-mail pelo link recebido antes de entrar."
                    : error.code === "over_email_send_rate_limit" ||
                        error.status === 429
                      ? "Limite de tentativas atingido. Aguarde alguns minutos e tente novamente."
                      : error.code === "invalid_credentials"
                        ? "E-mail ou senha incorretos. Confira os dados ou recupere sua senha."
                        : "Não foi possível concluir. Confira seus dados e tente novamente.",
                );
              if (mode !== "login")
                toast.success("Confira seu e-mail para continuar.");
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="E-mail">
            <input
              name="email"
              type="email"
              autoComplete="email"
              placeholder="voce@empresa.com.br"
              required
            />
          </Field>
          {mode !== "reset" && (
            <Field label="Senha">
              <input
                name="password"
                type="password"
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                minLength={10}
                required
                placeholder="No mínimo 10 caracteres"
              />
            </Field>
          )}
          <Submit busy={busy}>
            {mode === "login"
              ? "Entrar na plataforma"
              : mode === "signup"
                ? "Criar acesso"
                : "Enviar instruções"}
            <ArrowRight size={17} />
          </Submit>
        </form>
        <Button
          variant="ghost"
          onClick={() => setMode(mode === "login" ? "signup" : "login")}
        >
          {mode === "login"
            ? "Ainda não tem acesso? Cadastre-se"
            : "Voltar para o login"}
        </Button>
        {mode === "login" && (
          <Button variant="ghost" onClick={() => setMode("reset")}>
            Esqueci minha senha
          </Button>
        )}
        <small className="auth-footer">
          {BRAND.name} © {new Date().getFullYear()} · Uma solução IntegraLabs
        </small>
      </section>
    </main>
  );
}
export function ResetPassword() {
  const [busy, setBusy] = useState(false);
  return (
    <main className="auth-page">
      <section className="auth-form">
        <h1>Nova senha</h1>
        <form
          onSubmit={async (e) => {
            const v = formValues(e);
            setBusy(true);
            try {
              if (!supabase) throw new Error("Supabase não configurado.");
              const { error } = await supabase.auth.updateUser({
                password: v.password,
              });
              if (error) throw error;
              toast.success("Senha atualizada.");
              window.location.assign("/");
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nova senha">
            <input
              name="password"
              type="password"
              minLength={10}
              required
              autoComplete="new-password"
            />
          </Field>
          <Submit busy={busy}>Atualizar senha</Submit>
        </form>
      </section>
    </main>
  );
}
