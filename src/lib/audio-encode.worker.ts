import { Mp3Encoder } from "@breezystack/lamejs";
self.onmessage = (
  event: MessageEvent<{ pcm: Float32Array; sampleRate: number }>,
) => {
  try {
    const { pcm, sampleRate } = event.data;
    if (pcm.length > sampleRate * 125) throw new Error("Gravação muito longa.");
    const encoder = new Mp3Encoder(1, sampleRate, 96);
    const parts: Uint8Array<ArrayBuffer>[] = [];
    for (let i = 0; i < pcm.length; i += 1152) {
      const block = pcm.subarray(i, i + 1152),
        samples = new Int16Array(block.length);
      for (let j = 0; j < block.length; j++)
        samples[j] =
          Math.max(-1, Math.min(1, block[j])) * (block[j] < 0 ? 32768 : 32767);
      const encoded = encoder.encodeBuffer(samples);
      if (encoded.length) parts.push(new Uint8Array(encoded));
    }
    const last = encoder.flush();
    if (last.length) parts.push(new Uint8Array(last));
    const blob = new Blob(parts, { type: "audio/mpeg" });
    self.postMessage({ blob });
  } catch {
    self.postMessage({
      error: "Não foi possível preparar o áudio. Tente anexar um arquivo MP3.",
    });
  }
};
