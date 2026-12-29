import { useState } from "react";
const emojis = [
  ["😀", "sorriso feliz"],
  ["😄", "alegria"],
  ["😊", "sorriso"],
  ["🥰", "carinho"],
  ["😍", "amor"],
  ["😂", "risada"],
  ["😅", "alívio"],
  ["😉", "piscada"],
  ["🤔", "pensando"],
  ["😮", "surpresa"],
  ["😢", "tristeza"],
  ["🙏", "obrigado"],
  ["👍", "positivo"],
  ["👎", "negativo"],
  ["👏", "palmas"],
  ["🙌", "comemorar"],
  ["🤝", "acordo"],
  ["👋", "olá"],
  ["❤️", "coração"],
  ["💚", "coração verde"],
  ["✨", "brilho"],
  ["🎉", "festa"],
  ["✅", "confirmado"],
  ["📍", "local"],
  ["📞", "telefone"],
  ["📅", "agenda"],
  ["🏡", "casa"],
  ["📄", "documento"],
  ["🚀", "foguete"],
  ["💬", "conversa"],
  ["☀️", "bom dia"],
  ["🌙", "boa noite"],
];
export function EmojiPicker({
  onSelect,
  onClose,
}: {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  return (
    <div
      className="chat-emoji-picker"
      role="dialog"
      aria-label="Escolher emoji"
    >
      <div>
        <b>Emojis</b>
        <button type="button" onClick={onClose} aria-label="Fechar emojis">
          ×
        </button>
      </div>
      <input
        aria-label="Buscar emoji"
        placeholder="Buscar emoji"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="chat-emoji-grid">
        {emojis
          .filter((e) => e[1].includes(search.toLowerCase()))
          .map(([emoji, label]) => (
            <button
              type="button"
              key={emoji}
              title={label}
              aria-label={`Inserir ${label}`}
              onClick={() => onSelect(emoji)}
            >
              {emoji}
            </button>
          ))}
      </div>
    </div>
  );
}
