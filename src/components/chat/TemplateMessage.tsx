import { useEffect, useState } from "react";
import { ImageOff, ExternalLink, Image } from "lucide-react";
import { supabase } from "../../lib/supabase";
import type { HistoricalTemplate } from "../../lib/chat-template";
function CampaignImage({ org, asset }: { org: string; asset: string }) {
  const [state, setState] = useState({ url: "", error: "" });
  useEffect(() => {
    let active = true,
      objectUrl = "";
    const db = supabase;
    void (async () => {
      try {
        if (!asset || !db)
          throw new Error("Imagem original não registrada nesta campanha.");
        const { data, error } = await db
          .from("campaign_media")
          .select("storage_path")
          .eq("organization_id", org)
          .eq("id", asset)
          .maybeSingle();
        if (!active) return;
        if (
          error ||
          !data ||
          typeof data.storage_path !== "string" ||
          !new RegExp(`^${org}/campaigns/[a-f0-9-]{36}\\.(jpg|jpeg|png)$`).test(
            data.storage_path,
          )
        )
          throw new Error("Imagem original indisponível.");
        const file = await db.storage.from("media").download(data.storage_path);
        if (
          file.error ||
          !file.data ||
          file.data.size > 5 * 1024 * 1024 ||
          !["image/jpeg", "image/png"].includes(file.data.type)
        )
          throw new Error("Não foi possível carregar a imagem original.");
        objectUrl = URL.createObjectURL(file.data);
        if (active) setState({ url: objectUrl, error: "" });
        else URL.revokeObjectURL(objectUrl);
      } catch (error) {
        if (active)
          setState({
            url: "",
            error:
              error instanceof Error ? error.message : "Imagem indisponível.",
          });
      }
    })();
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [org, asset]);
  return state.url ? (
    <a href={state.url} target="_blank" rel="noreferrer">
      <img
        src={state.url}
        alt="Imagem da campanha enviada"
        onError={() =>
          setState({ url: "", error: "Imagem original indisponível." })
        }
      />
    </a>
  ) : (
    <div className="chat-template-image-notice">
      {state.error ? <ImageOff size={24} /> : <Image size={24} />}
      <span>{state.error || "Carregando imagem…"}</span>
    </div>
  );
}
export function TemplateMessage({
  org,
  template,
  loading,
}: {
  org: string;
  template: HistoricalTemplate;
  loading: boolean;
}) {
  if (loading) return <p>Carregando conteúdo da campanha…</p>;
  return (
    <div className="chat-template-message">
      {template.image && <CampaignImage org={org} asset={template.assetId} />}
      {template.sections.map((section, index) => (
        <p className={`chat-template-${section.kind}`} key={index}>
          {section.text}
        </p>
      ))}
      {template.incomplete && (
        <p className="chat-template-incomplete">
          O conteúdo completo desta mensagem não está disponível no histórico
          salvo.
        </p>
      )}
      {template.buttons.length > 0 && (
        <div className="chat-template-buttons">
          {template.buttons.map((button, index) =>
            button.url ? (
              <a href={button.url} key={index} target="_blank" rel="noreferrer">
                <ExternalLink size={14} />
                {button.text}
              </a>
            ) : (
              <span key={index}>{button.text}</span>
            ),
          )}
        </div>
      )}
      <small
        className="chat-template-source"
        title="Histórico recuperado do template e das variáveis da campanha. Registros antigos não guardam uma cópia imutável; alterações posteriores podem afetar esta visualização."
      >
        {template.campaignName || template.name} · conteúdo da campanha
      </small>
    </div>
  );
}
