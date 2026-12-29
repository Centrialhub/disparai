import { useEffect, useRef, useState } from "react";
import {
  Download,
  FileText,
  Image,
  LoaderCircle,
  Play,
  Volume2,
} from "lucide-react";
import { fetchChatMedia } from "../../lib/chat";
import type { Row } from "../../lib/data";
export function ChatMedia({
  org,
  message,
  enabled,
}: {
  org: string;
  message: Row;
  enabled: boolean;
}) {
  const [url, setUrl] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const content = message.content as Record<string, Record<string, string>>;
  const filename =
    content.chat_media?.filename ??
    content[String(message.type)]?.filename ??
    "arquivo";
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const Icon =
    message.type === "audio"
      ? Volume2
      : message.type === "video"
        ? Play
        : message.type === "document"
          ? FileText
          : Image;
  return (
    <div className="chat-message-media">
      {url ? (
        message.type === "audio" ? (
          <audio controls src={url} />
        ) : message.type === "video" ? (
          <video controls src={url} playsInline preload="metadata" />
        ) : message.type === "document" ? (
          <a href={url} download={filename}>
            <FileText size={24} />
            {filename}
            <Download size={18} />
          </a>
        ) : (
          <a href={url} target="_blank" rel="noreferrer">
            <img src={url} alt="Imagem recebida na conversa" loading="lazy" />
          </a>
        )
      ) : (
        <button
          type="button"
          disabled={busy || !enabled}
          title={
            enabled
              ? "Carregar arquivo privado"
              : "Visualização ainda não habilitada nesta conta"
          }
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const loaded = await fetchChatMedia(org, message.id);
              if (active.current) setUrl(loaded);
              else URL.revokeObjectURL(loaded);
            } catch (e) {
              if (active.current)
                setError(
                  e instanceof Error ? e.message : "Mídia indisponível.",
                );
            } finally {
              if (active.current) setBusy(false);
            }
          }}
        >
          {busy ? (
            <LoaderCircle className="metric-spin" size={24} />
          ) : (
            <Icon size={26} />
          )}
          <span>
            {message.type === "audio"
              ? "Ouvir áudio"
              : message.type === "video"
                ? "Carregar vídeo"
                : message.type === "document"
                  ? filename
                  : "Carregar imagem"}
            <small>
              {enabled
                ? "Arquivo privado · clique para abrir"
                : "Mídia recebida · visualização indisponível"}
            </small>
          </span>
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
