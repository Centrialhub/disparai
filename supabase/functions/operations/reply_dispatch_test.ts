import { dispatchManualReply } from "../_shared/reply-dispatch.ts";
import { encryptSecret } from "../_shared/security.ts";
import type { DB } from "../_shared/runtime.ts";
const org = "11111111-1111-4111-8111-111111111111",
  message = "22222222-2222-4222-8222-222222222222",
  actor = "33333333-3333-4333-8333-333333333333";
function assert(v: unknown): asserts v {
  if (!v) throw new Error("Assertion failed");
}
async function scenario({
  claimed = true,
  ready = true,
  fail = "",
  enabled = true,
} = {}) {
  const names = [
    "OUTBOUND_ENABLED",
    "HUMAN_REPLIES_ENABLED",
    "CREDENTIAL_ENCRYPTION_KEY",
    "META_GRAPH_VERSION",
  ];
  const previous = names.map((n) => Deno.env.get(n)),
    original = globalThis.fetch;
  Deno.env.set(names[0], "false");
  Deno.env.set(names[1], enabled ? "true" : "false");
  Deno.env.set(names[2], btoa("a".repeat(32)));
  Deno.env.set(names[3], "v27.0");
  const encrypted = await encryptSecret(
    { access_token: "meta-test-placeholder", phone_number_id: "123456" },
    btoa("a".repeat(32)),
  );
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  let sends = 0;
  const db = {
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      if (name === "claim_human_reply")
        return {
          data: claimed
            ? {
                claimed: true,
                status: "leased",
                id: "job",
                token: "lease",
                connection_id: "connection",
                phone_number_id: "123456",
                to: "+5511999999999",
                conversation_id: "conversation",
                content: { text: "Resposta autorizada" },
              }
            : { status: "leased" },
          error: null,
        };
      if (name === "delivery_ready") return { data: ready, error: null };
      if (name === "load_integration_secret")
        return { data: encrypted, error: null };
      if (name === "finish_delivery") return { data: null, error: null };
      throw new Error("Unexpected RPC");
    },
  } as unknown as DB;
  globalThis.fetch = async (input, options) => {
    sends++;
    assert(
      String(input) === "https://graph.facebook.com/v27.0/123456/messages",
    );
    const payload = JSON.parse(String(options?.body));
    assert(
      payload.to === "5511999999999" &&
        payload.text.body === "Resposta autorizada",
    );
    if (fail === "transport") throw Error("network");
    return fail === "rejected"
      ? Response.json({ error: {} }, { status: 400 })
      : Response.json({ messages: [{ id: "wamid.test" }] });
  };
  try {
    const result = await dispatchManualReply(db, org, message, actor);
    return { result, calls, sends };
  } finally {
    globalThis.fetch = original;
    names.forEach((n, i) =>
      previous[i] === undefined
        ? Deno.env.delete(n)
        : Deno.env.set(n, previous[i]!),
    );
  }
}
Deno.test(
  "resposta imediata: somente a mensagem selecionada, sem claim global de campanhas ou IA",
  async () => {
    const { result, calls, sends } = await scenario();
    assert(result.status === "sent" && sends === 1);
    assert(
      JSON.stringify(calls[0].args) === JSON.stringify({ org, message, actor }),
    );
    assert(
      calls.every(
        (c) =>
          ![
            "claim_delivery_owned",
            "claim_ai_owned",
            "worker_acquire_token",
          ].includes(c.name),
      ),
    );
    assert(calls.at(-1)?.args.outcome === "sent");
  },
);
Deno.test(
  "resposta imediata: requisição repetida e mudança de controle não enviam",
  async () => {
    const repeated = await scenario({ claimed: false });
    assert(repeated.sends === 0 && repeated.calls.length === 1);
    const changed = await scenario({ ready: false });
    assert(changed.sends === 0 && changed.result.status === "failed");
  },
);
Deno.test(
  "resposta imediata: timeout fica incerto, rejeição fica falha e não há repetição",
  async () => {
    for (const fail of ["transport", "rejected"]) {
      const r = await scenario({ fail });
      assert(r.sends === 1);
      assert(
        r.result.status === (fail === "transport" ? "uncertain" : "failed"),
      );
    }
  },
);
Deno.test(
  "resposta imediata: flag desligada bloqueia antes de reservar mensagem",
  async () => {
    let rejected = false;
    try {
      await scenario({ enabled: false });
    } catch {
      rejected = true;
    }
    assert(rejected);
  },
);
