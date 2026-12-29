import { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2, LoaderCircle } from "lucide-react";
export function VoiceRecorder({
  onReady,
  onClose,
}: {
  onReady: (file: File) => void;
  onClose: () => void;
}) {
  const [seconds, setSeconds] = useState(0),
    [error, setError] = useState(""),
    [encoding, setEncoding] = useState(false),
    [started, setStarted] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    discard = useRef(false),
    worker = useRef<Worker | null>(null);
  useEffect(() => {
    let active = true;
    discard.current = false;
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
          throw new Error(
            "Gravação não disponível neste navegador. Você pode anexar um arquivo de áudio.",
          );
        const source = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        if (!active) {
          source.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = source;
        const chunks: Blob[] = [];
        const r = new MediaRecorder(source);
        recorder.current = r;
        r.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        r.onerror = () => {
          discard.current = true;
          source.getTracks().forEach((t) => t.stop());
          if (active)
            setError(
              "Não foi possível gravar. Confira o microfone e tente novamente.",
            );
        };
        r.onstop = () => {
          source.getTracks().forEach((t) => t.stop());
          if (discard.current || !active) return;
          setEncoding(true);
          void (async () => {
            let ctx: AudioContext | null = null;
            try {
              ctx = new AudioContext({ sampleRate: 44100 });
              const audio = await ctx.decodeAudioData(
                await new Blob(chunks, { type: r.mimeType }).arrayBuffer(),
              );
              const pcm = audio.getChannelData(0).slice();
              await ctx.close();
              ctx = null;
              if (!active || discard.current) return;
              const w = new Worker(
                new URL("../../lib/audio-encode.worker.ts", import.meta.url),
                { type: "module" },
              );
              worker.current = w;
              w.onmessage = (
                event: MessageEvent<{ blob?: Blob; error?: string }>,
              ) => {
                w.terminate();
                worker.current = null;
                if (!active) return;
                if (event.data.blob)
                  onReady(
                    new File([event.data.blob], `audio-${Date.now()}.mp3`, {
                      type: "audio/mpeg",
                    }),
                  );
                else {
                  setError(event.data.error ?? "Falha ao preparar o áudio.");
                  setEncoding(false);
                }
              };
              w.onerror = () => {
                w.terminate();
                if (active) {
                  setError("Não foi possível preparar o áudio.");
                  setEncoding(false);
                }
              };
              w.postMessage({ pcm, sampleRate: audio.sampleRate }, [
                pcm.buffer,
              ]);
            } catch {
              if (active) {
                setError(
                  "Não foi possível preparar a gravação. Tente novamente ou anexe um MP3.",
                );
                setEncoding(false);
              }
            } finally {
              if (ctx) void ctx.close();
            }
          })();
        };
        r.start(250);
        setStarted(true);
      } catch (e) {
        if (active)
          setError(
            e instanceof Error
              ? e.message
              : "Microfone indisponível. Confira a permissão do navegador.",
          );
      }
    })();
    return () => {
      active = false;
      discard.current = true;
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((t) => t.stop());
      worker.current?.terminate();
    };
  }, [onReady]);
  useEffect(() => {
    if (error || encoding || !started) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [error, encoding, started]);
  useEffect(() => {
    if (seconds >= 120 && recorder.current?.state === "recording")
      recorder.current.stop();
  }, [seconds]);
  return (
    <div
      className="chat-voice-recorder"
      role="region"
      aria-label="Gravador de áudio"
    >
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <span className="record-dot" />
          <Mic size={18} />
          <strong>
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </strong>
          <span>
            {encoding
              ? "Preparando áudio…"
              : started
                ? "Gravando · até 2 minutos"
                : "Aguardando microfone…"}
          </span>
        </>
      )}
      <button
        type="button"
        aria-label="Cancelar gravação"
        onClick={() => {
          discard.current = true;
          onClose();
        }}
      >
        <Trash2 size={20} />
      </button>
      {!error && (
        <button
          type="button"
          disabled={encoding || !started}
          onClick={() =>
            recorder.current?.state === "recording" && recorder.current.stop()
          }
          aria-label="Concluir gravação"
        >
          {encoding ? (
            <LoaderCircle className="metric-spin" size={20} />
          ) : (
            <Square size={20} />
          )}
        </button>
      )}
    </div>
  );
}
