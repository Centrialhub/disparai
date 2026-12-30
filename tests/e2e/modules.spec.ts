import { test, expect, type Page } from "@playwright/test";
const org = "11111111-1111-4111-8111-111111111111",
  user = "22222222-2222-4222-8222-222222222222",
  contact = "33333333-3333-4333-8333-333333333333",
  connection = "44444444-4444-4444-8444-444444444444",
  template = "55555555-5555-4555-8555-555555555555",
  conversation = "66666666-6666-4666-8666-666666666666";
type RecordData = Record<string, unknown>;
async function backend(
  page: Page,
  role = "admin",
  empty = false,
  humanReplies = false,
  campaignsEnabled = false,
  chatFeatures = false,
  immediateReplies = false,
) {
  const userData = {
    id: user,
    email: "teste@example.com",
    aud: "authenticated",
    role: "authenticated",
    created_at: "2026-01-01T00:00:00Z",
    user_metadata: { display_name: "Operador de teste" },
  };
  await page.addInitScript(
    ({ userData }) => {
      if (!localStorage.getItem("sb-benxvkkscvnouuosdtyx-auth-token"))
        localStorage.setItem(
          "sb-benxvkkscvnouuosdtyx-auth-token",
          JSON.stringify({
            access_token: "e2e-access-token",
            refresh_token: "e2e-refresh-token",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            token_type: "bearer",
            user: userData,
          }),
        );
    },
    { userData },
  );
  const row = (values: RecordData) => ({
    id: crypto.randomUUID(),
    organization_id: org,
    created_at: "2026-01-01T00:00:00Z",
    ...values,
  });
  const tables: Record<string, RecordData[]> = {
    organizations: [row({ id: org, name: "Empresa de teste", settings: {} })],
    organization_members: [{ organization_id: org, user_id: user, role }],
    contacts: [
      row({
        id: contact,
        name: "Contato autorizado",
        phone: "+5511999999999",
        source: "manual",
      }),
    ],
    contact_consents: [
      row({
        contact_id: contact,
        granted_at: "2020-01-01T00:00:00Z",
        revoked_at: null,
      }),
    ],
    connections: [
      row({
        id: connection,
        name: "Número oficial",
        provider: "meta",
        status: "open",
        phone_number_id: "123456",
      }),
    ],
    templates: [
      row({
        id: template,
        connection_id: connection,
        name: "boas_vindas",
        status: "APPROVED",
        language: "pt_BR",
        category: "UTILITY",
        components: [{ type: "BODY", text: "Olá! Bem-vindo." }],
      }),
    ],
    conversations: [
      row({
        id: conversation,
        contact_id: contact,
        connection_id: connection,
        control: "ai",
        control_version: 0,
        last_customer_message_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        unread_count: 1,
      }),
    ],
    messages: [
      row({
        conversation_id: conversation,
        direction: "inbound",
        sender_type: "contact",
        type: "text",
        external_id: "wamid.fixture.incoming",
        status: "received",
        content: { text: { body: "Preciso de ajuda" } },
      }),
    ],
  };
  if (empty) {
    tables.organizations = [];
    tables.connections = [];
  }
  const calls: { name: string; body: RecordData }[] = [];
  const applyListConsent = (
    body: RecordData,
    listId: string,
    phones?: unknown[],
  ) => {
    if (body.confirmed !== true) throw new Error("Confirmação obrigatória");
    let registered = 0,
      already_authorized = 0,
      excluded = 0;
    const ids = (tables.contact_list_members ?? [])
      .filter((m) => m.list_id === listId)
      .map((m) => m.contact_id);
    const leads = tables.contacts.filter(
      (c) => ids.includes(c.id) && (!phones || phones.includes(c.phone)),
    );
    for (const c of leads) {
      if (
        (tables.opt_outs ?? []).some((o) => o.contact_id === c.id) ||
        tables.contact_consents.some(
          (cc) => cc.contact_id === c.id && cc.revoked_at,
        )
      ) {
        excluded++;
        continue;
      }
      if (
        tables.contact_consents.some(
          (cc) => cc.contact_id === c.id && !cc.revoked_at,
        )
      ) {
        already_authorized++;
        continue;
      }
      tables.contact_consents.push(
        row({
          contact_id: c.id,
          source: body.consent_source,
          evidence: body.consent_evidence,
          granted_at: new Date().toISOString(),
          revoked_at: null,
          recorded_by: user,
        }),
      );
      registered++;
    }
    return {
      list_id: listId,
      total: leads.length,
      registered,
      already_authorized,
      excluded,
    };
  };

  await page.route(
    "https://benxvkkscvnouuosdtyx.supabase.co/**",
    async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        path = url.pathname;
      if (path === "/auth/v1/user") {
        if (req.method() === "PUT")
          Object.assign(userData.user_metadata, req.postDataJSON().data);
        return route.fulfill({ json: userData });
      }
      if (path.startsWith("/storage/v1/object/chat-media/")) {
        expect(path).toContain(org + "/conversations/");
        expect(req.method()).toBe("POST");
        expect(req.headers().authorization).toBe("Bearer e2e-access-token");
        calls.push({ name: "storage.chat.upload", body: { path } });
        return route.fulfill({
          json: { Id: "chat-upload-fixture", Key: path },
        });
      }
      if (path.startsWith("/storage/v1/object/media/")) {
        expect(path).toContain(org + "/campaigns/");
        expect(req.method()).toBe("POST");
        expect(req.headers().authorization).toBe("Bearer e2e-access-token");
        return route.fulfill({
          json: {
            Id: "media-upload-fixture",
            Key: path.slice("/storage/v1/object/".length),
          },
        });
      }
      if (path.startsWith("/functions/v1/")) {
        const body = req.postDataJSON();
        calls.push({ name: body.action, body });
        if (body.action === "readiness")
          return route.fulfill({
            json: {
              evolution: {
                configured: true,
                expected_version: "2.3.7",
                read_only: true,
              },
              outbound_enabled: false,
              campaigns_enabled: campaignsEnabled,
              human_replies_enabled: humanReplies,
              chat_media_version: chatFeatures ? 1 : 0,
              chat_dispatch_version: immediateReplies ? 1 : 0,
              webhook_configured: false,
              graph_version_configured: false,
              openai_configured: false,
              webhook_url: "https://example.test/webhook",
            },
          });
        if (body.action === "chat.dispatch") {
          expect(immediateReplies).toBe(true);
          const m = tables.messages.find((m) => m.id === body.message_id);
          if (m) m.status = "sent";
          return route.fulfill({
            json: { message_id: body.message_id, status: "sent" },
          });
        }
        if (body.action === "chat.media.prepare") {
          expect(chatFeatures).toBe(true);
          expect(body.storage_path).toContain(
            org + "/conversations/" + conversation + "/",
          );
          return route.fulfill({
            json: {
              id: "77777777-7777-4777-8777-777777777777",
              kind: "document",
              filename: body.filename,
            },
          });
        }
        if (body.action === "chat.media.read") {
          expect(chatFeatures).toBe(true);
          return route.fulfill({
            body: Buffer.from("%PDF-1.7 fixture"),
            contentType: "application/octet-stream",
            headers: {
              "X-Media-Type": "application/pdf",
              "Access-Control-Expose-Headers": "X-Media-Type",
            },
          });
        }
        if (body.action === "campaign.preview_existing") {
          const campaign = tables.campaigns.find(
            (c) => c.id === body.campaign_id,
          )!;
          const ids = (tables.campaign_recipients ?? [])
            .filter((r) => r.campaign_id === campaign.id)
            .map((r) => r.contact_id);
          const authorized = ids.filter((id) =>
            tables.contact_consents.some(
              (cc) => cc.contact_id === id && !cc.revoked_at,
            ),
          ).length;
          return route.fulfill({
            json: {
              campaign_id: campaign.id,
              name: campaign.name,
              status: campaign.status,
              scheduled_at: campaign.scheduled_at ?? null,
              total: ids.length,
              authorized,
              excluded: ids.length - authorized,
            },
          });
        }
        if (body.action === "campaign.prepare") {
          expect(body.confirmed).toBe(true);
          expect(body.confirmed_count).toBeGreaterThan(0);
          const campaign = tables.campaigns.find(
            (c) => c.id === body.campaign_id,
          )!;
          campaign.status = campaign.scheduled_at ? "scheduled" : "queued";
          return route.fulfill({
            json: {
              campaign_id: campaign.id,
              status: campaign.status,
              queued: body.confirmed_count,
            },
          });
        }
        if (body.action === "campaign.preview") {
          const ids = body.contacts as string[];
          const total = new Set(ids).size,
            authorized = ids.filter(
              (id) =>
                tables.contact_consents.some(
                  (c) => c.contact_id === id && !c.revoked_at,
                ) && !(tables.opt_outs ?? []).some((o) => o.contact_id === id),
            ).length;
          return route.fulfill({
            json: { total, authorized, excluded: total - authorized },
          });
        }
        if (body.action === "campaign.submit") {
          expect(body.confirmed).toBe(true);
          const config = body.configuration as RecordData,
            id = crypto.randomUUID();
          tables.campaigns ??= [];
          tables.campaigns.push(
            row({
              ...config,
              id,
              name: config.campaign_name,
              status:
                body.delivery_mode === "schedule" ? "scheduled" : "queued",
              scheduled_at: config.scheduled,
            }),
          );
          return route.fulfill({
            json: {
              campaign_id: id,
              queued: body.confirmed_count,
              total: (config.contacts as string[]).length,
              excluded:
                (config.contacts as string[]).length -
                Number(body.confirmed_count),
              scheduled_at: config.scheduled,
              mode: body.delivery_mode,
              status:
                body.delivery_mode === "schedule" ? "scheduled" : "queued",
            },
          });
        }
        if (body.action === "meta.draft") {
          const current = tables.connections.find(
            (r) =>
              (r.phone_number_id ?? r.pending_phone_number_id) ===
              body.phone_number_id,
          );
          if (current) Object.assign(current, { name: body.name });
          else
            tables.connections.push(
              row({
                id: connection,
                provider: "meta",
                status: "unverified",
                instance_name: "meta_" + body.phone_number_id,
                name: body.name,
                waba_id: body.waba_id,
                phone_number_id: null,
                pending_phone_number_id: body.phone_number_id,
              }),
            );
          return route.fulfill({
            json: {
              saved: true,
              connection_id: connection,
              status: current?.status ?? "unverified",
            },
          });
        }
        if (body.action === "media.prepare")
          return route.fulfill({
            json: {
              asset_id: "99999999-9999-4999-8999-999999999999",
              preview_url: "https://example.test/header.png",
            },
          });
        if (body.action === "evolution.test")
          return route.fulfill({
            json: {
              version: "2.3.7",
              authenticated: true,
              official_count: 1,
              skipped: [],
              read_only: true,
            },
          });
        return route.fulfill({
          status: 503,
          json: { error: "Configure a integração antes de continuar." },
        });
      }
      if (path.startsWith("/rest/v1/rpc/")) {
        const name = path.split("/").pop()!,
          body = req.postDataJSON();
        calls.push({ name, body });
        if (name === "create_organization") {
          tables.organizations.push(row({ id: org, name: body.org_name }));
          return route.fulfill({ json: org });
        }
        if (name === "has_role")
          return route.fulfill({ json: body.roles.includes(role) });
        if (name === "manage_resource") {
          const table = (
            {
              agent: "ai_agents",
              base: "knowledge_bases",
              document: "knowledge_documents",
              automation: "automation_rules",
            } as Record<string, string>
          )[body.resource];
          tables[table] ??= [];
          const id = body.record_id ?? crypto.randomUUID();
          if (body.operation === "delete")
            tables[table] = tables[table].filter((r) => r.id !== id);
          else {
            const existing = tables[table].find((r) => r.id === id);
            const values = {
              ...body.data,
              id,
              status: body.resource === "document" ? "ready" : "draft",
              active: body.data?.active ?? true,
            };
            if (existing) Object.assign(existing, values);
            else tables[table].push(row(values));
          }
          return route.fulfill({ json: id });
        }
        if (name === "take_conversation") {
          const c = tables.conversations[0];
          expect(body.expected_version).toBe(c.control_version);
          c.control = body.desired;
          c.control_version = Number(c.control_version) + 1;
          c.assigned_to = user;
          return route.fulfill({ json: c.control_version });
        }
        if (name === "update_conversation") {
          if (body.note) {
            tables.conversation_notes ??= [];
            tables.conversation_notes.push(
              row({ conversation_id: conversation, content: body.note }),
            );
          }
          return route.fulfill({ json: null });
        }
        if (name === "chat_capabilities")
          return route.fulfill({
            json: {
              version: 1,
              media: chatFeatures,
              replies: chatFeatures,
              reactions: chatFeatures,
            },
          });
        if (name === "mark_conversation_read") {
          const c = tables.conversations.find(
            (c) => c.id === body.conversation,
          );
          if (c) c.unread_count = 0;
          return route.fulfill({ json: null });
        }
        if (name === "enqueue_chat_message") {
          expect(chatFeatures).toBe(true);
          const id = crypto.randomUUID();
          const kind =
            body.reaction_emoji !== null
              ? "reaction"
              : body.asset
                ? "document"
                : "text";
          tables.messages.push(
            row({
              id,
              conversation_id: body.conversation,
              direction: "outbound",
              sender_type: "human",
              type: kind,
              status: "pending",
              content: {
                text: body.text_body,
                ...(body.asset
                  ? {
                      chat_media: {
                        asset_id: body.asset,
                        filename: "proposta.pdf",
                      },
                    }
                  : {}),
                ...(body.reply_to
                  ? { context: { local_id: body.reply_to } }
                  : {}),
              },
            }),
          );
          return route.fulfill({ json: id });
        }
        if (name === "enqueue_reply") {
          const id = crypto.randomUUID();
          tables.messages.push(
            row({
              id,
              conversation_id: body.conversation,
              direction: "outbound",
              sender_type: "human",
              type: "text",
              status: "pending",
              content: { text: body.text_body },
            }),
          );
          return route.fulfill({ json: id });
        }
        if (name === "confirm_campaign_consent") {
          const ids = body.campaign
            ? (tables.campaign_recipients ?? [])
                .filter((r) => r.campaign_id === body.campaign)
                .map((r) => r.contact_id)
            : (body.contacts as string[]);
          let registered = 0,
            already_authorized = 0,
            excluded = 0;
          for (const c of tables.contacts.filter((c) => ids.includes(c.id))) {
            if (
              (tables.opt_outs ?? []).some((o) => o.contact_id === c.id) ||
              tables.contact_consents.some(
                (cc) => cc.contact_id === c.id && cc.revoked_at,
              )
            ) {
              excluded++;
              continue;
            }
            if (
              tables.contact_consents.some(
                (cc) => cc.contact_id === c.id && !cc.revoked_at,
              )
            ) {
              already_authorized++;
              continue;
            }
            tables.contact_consents.push(
              row({
                contact_id: c.id,
                source: body.consent_source,
                evidence: body.consent_evidence,
                granted_at: new Date().toISOString(),
                revoked_at: null,
                recorded_by: user,
              }),
            );
            registered++;
          }
          return route.fulfill({
            json: {
              registered,
              already_authorized,
              excluded,
              total: ids.length,
            },
          });
        }
        if (name === "add_campaign_contact") {
          const campaign = tables.campaigns.find((c) => c.id === body.campaign);
          if (campaign?.status !== "draft")
            return route.fulfill({
              status: 400,
              json: { message: "Somente rascunhos aceitam números" },
            });
          const entry = body.entry as RecordData;
          let c = tables.contacts.find((c) => c.phone === entry.phone);
          if (!c) {
            c = row({ ...entry, name: entry.name || entry.phone });
            tables.contacts.push(c);
          }
          tables.campaign_recipients ??= [];
          const added = !tables.campaign_recipients.some(
            (r) => r.campaign_id === body.campaign && r.contact_id === c.id,
          );
          if (added)
            tables.campaign_recipients.push(
              row({
                campaign_id: body.campaign,
                contact_id: c.id,
                status: "pending",
              }),
            );
          return route.fulfill({
            json: {
              campaign_id: body.campaign,
              contact_id: c.id,
              added,
              authorized: tables.contact_consents.some(
                (cc) => cc.contact_id === c.id && !cc.revoked_at,
              ),
              consent_status: "not_provided",
            },
          });
        }
        if (name === "confirm_list_consent")
          return route.fulfill({
            json: applyListConsent(body, String(body.list_id)),
          });
        if (
          name === "import_contact_list" ||
          (name === "import_authorized_contact_list" && !body.list_id)
        ) {
          tables.contact_lists ??= [];
          tables.contact_list_members ??= [];
          const previous = tables.contact_lists.find(
            (l) => l.import_key === (body.import_id ?? body.request_id),
          );
          if (previous)
            return route.fulfill({
              json: { list_id: previous.id, repeated: true },
            });
          const id = crypto.randomUUID();
          tables.contact_lists.push(
            row({
              id,
              name: body.list_name,
              source_filename: body.filename,
              import_key: body.import_id ?? body.request_id,
            }),
          );
          for (const entry of body.entries as RecordData[]) {
            let c = tables.contacts.find((c) => c.phone === entry.phone);
            if (!c) {
              c = row({ ...entry, source: "lista importada" });
              tables.contacts.push(c);
            }
            if (
              !tables.contact_list_members.some(
                (m) => m.list_id === id && m.contact_id === c.id,
              )
            )
              tables.contact_list_members.push(
                row({ list_id: id, contact_id: c.id }),
              );
          }
          return route.fulfill({
            json: {
              list_id: id,
              total: tables.contact_list_members.filter((m) => m.list_id === id)
                .length,
              ...(name === "import_authorized_contact_list"
                ? {
                    consent: applyListConsent(
                      body,
                      id,
                      (body.entries as RecordData[]).map((e) => e.phone),
                    ),
                  }
                : {}),
            },
          });
        }
        if (
          name === "merge_contact_list" ||
          (name === "import_authorized_contact_list" && body.list_id)
        ) {
          const id = body.list_id as string;
          tables.contact_list_members ??= [];
          let created = 0,
            updated = 0,
            added = 0;
          for (const entry of body.entries as RecordData[]) {
            let c = tables.contacts.find((c) => c.phone === entry.phone);
            if (!c) {
              c = row({ ...entry, source: "atualização de lista" });
              tables.contacts.push(c);
              created++;
            } else if (body.update_existing) {
              if (entry.name !== entry.phone && c.name !== entry.name) {
                c.name = entry.name;
                updated++;
              }
              if (entry.email) c.email = entry.email;
              c.custom_fields = {
                ...((c.custom_fields as RecordData) ?? {}),
                ...((entry.custom_fields as RecordData) ?? {}),
              };
            }
            if (
              !tables.contact_list_members.some(
                (m) => m.list_id === id && m.contact_id === c.id,
              )
            ) {
              tables.contact_list_members.push(
                row({ list_id: id, contact_id: c.id }),
              );
              added++;
            }
          }
          return route.fulfill({
            json: {
              list_id: id,
              created,
              updated,
              added,
              total: tables.contact_list_members.filter((m) => m.list_id === id)
                .length,
              ...(name === "import_authorized_contact_list"
                ? {
                    consent: applyListConsent(
                      body,
                      id,
                      (body.entries as RecordData[]).map((e) => e.phone),
                    ),
                  }
                : {}),
            },
          });
        }
        if (name === "campaign_list_contacts") {
          const ids = (tables.contact_list_members ?? [])
            .filter((m) => m.list_id === body.list_id)
            .map((m) => m.contact_id);
          return route.fulfill({
            json: tables.contacts
              .filter((c) => ids.includes(c.id))
              .map((c) => ({
                ...c,
                authorized:
                  !(tables.opt_outs ?? []).some((o) => o.contact_id === c.id) &&
                  tables.contact_consents.some(
                    (cc) => cc.contact_id === c.id && !cc.revoked_at,
                  ),
              })),
          });
        }
        if (name === "contact_audiences") {
          const table =
              body.kind === "campaigns" ? "campaigns" : "contact_lists",
            members =
              body.kind === "campaigns"
                ? "campaign_recipients"
                : "contact_list_members",
            key = body.kind === "campaigns" ? "campaign_id" : "list_id";
          return route.fulfill({
            json: (tables[table] ?? []).map((b) => ({
              ...b,
              total: (tables[members] ?? []).filter((m) => m[key] === b.id)
                .length,
            })),
          });
        }
        if (name === "audience_contacts") {
          const members =
              body.kind === "campaigns"
                ? "campaign_recipients"
                : "contact_list_members",
            key = body.kind === "campaigns" ? "campaign_id" : "list_id";
          const ids = (tables[members] ?? [])
            .filter((m) => m[key] === body.audience)
            .map((m) => m.contact_id);
          const found = tables.contacts.filter(
            (c) =>
              ids.includes(c.id) &&
              (String(c.name) + String(c.phone))
                .toLowerCase()
                .includes(String(body.query_text ?? "").toLowerCase()),
          );
          return route.fulfill({
            json: {
              total: found.length,
              rows: found.slice(
                Number(body.page_number ?? 0) * 100,
                (Number(body.page_number ?? 0) + 1) * 100,
              ),
            },
          });
        }
        if (name === "save_campaign") {
          tables.campaigns ??= [];
          const id = crypto.randomUUID();
          tables.campaigns.push(
            row({
              id,
              name: body.campaign_name,
              status: "draft",
              scheduled_at: body.scheduled,
              agent_id: body.agent,
              connection_id: body.connection,
              template_id: body.template,
              variables: body.variables_data,
              audience_list_id: body.audience_list,
            }),
          );
          tables.campaign_recipients ??= [];
          for (const cid of body.contacts as string[])
            tables.campaign_recipients.push(
              row({ campaign_id: id, contact_id: cid, status: "pending" }),
            );
          return route.fulfill({ json: id });
        }
        if (name === "report_summary")
          return route.fulfill({
            json: {
              campaigns: 0,
              outbound: 0,
              delivered: 0,
              read: 0,
              inbound: 1,
              failed: 0,
              human: 1,
              ai: 0,
              qualified: 0,
              tokens: 0,
              ai_cost: 0,
              meta_cost: null,
              campaign_results: [],
              by_number: [],
              by_agent: [],
            },
          });
        return route.fulfill({ json: null });
      }
      if (path.startsWith("/rest/v1/")) {
        let rows = tables[path.split("/").pop()!] ?? [];
        for (const [key, value] of url.searchParams) {
          if (value.startsWith("eq."))
            rows = rows.filter((r) => String(r[key]) === value.slice(3));
          if (value.startsWith("in.("))
            rows = rows.filter((r) =>
              value.slice(4, -1).split(",").includes(String(r[key])),
            );
        }
        const data =
          url.searchParams.get("select") === "settings"
            ? (rows[0] ?? {})
            : rows;
        return route.fulfill({
          json: data,
          headers: {
            "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}`,
            "access-control-expose-headers": "content-range",
          },
        });
      }
      return route.abort();
    },
  );
  return { tables, calls };
}
test("todas as rotas autenticadas renderizam sem telas ilustrativas ou erros de JavaScript", async ({
  page,
}) => {
  await backend(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [path, title] of [
    ["/", "Seu próximo grande resultado começa aqui."],
    ["/conversas", "Conversas"],
    ["/campanhas", "Campanhas"],
    ["/agentes", "Agentes de IA"],
    ["/conhecimento", "Base de conhecimento"],
    ["/contatos", "Contatos"],
    ["/templates", "Templates"],
    ["/numeros", "Meus números"],
    ["/relatorios", "Relatórios"],
    ["/integracoes", "Integrações"],
    ["/configuracoes", "Configurações"],
    ["/automacoes", "Automações"],
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: title, exact: true, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("Esta área ainda não está habilitada.", { exact: false }),
    ).toHaveCount(0);
  }
  await page.goto("/configuracoes");
  await expect(
    page.getByLabel("Nome de exibição", { exact: true }),
  ).toHaveValue("Operador de teste");
  await page
    .getByLabel("Nome de exibição", { exact: true })
    .fill("Operador atualizado");
  await page
    .getByRole("button", { name: "Salvar perfil", exact: true })
    .click();
  await expect(
    page.getByText("Perfil atualizado.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByLabel("Nome de exibição", { exact: true }),
  ).toHaveValue("Operador atualizado");
  await expect(page.locator(".user-menu")).toContainText("Operador atualizado");
  expect(errors).toEqual([]);
});
test("agente e conteúdo persistem após atualizar a página", async ({
  page,
}) => {
  await backend(page);
  await page.goto("/agentes");
  await page.getByRole("button", { name: "Novo agente", exact: true }).click();
  await page.getByLabel("Nome do agente").fill("Agente operacional");
  await page
    .getByLabel("Como o agente deve se apresentar?")
    .fill("Sou o assistente da empresa.");
  await page
    .getByRole("button", { name: "Salvar rascunho", exact: true })
    .click();
  await expect(
    page.getByText("Rascunho salvo.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole("cell", { name: "Agente operacional", exact: true }),
  ).toBeVisible();
  await page.goto("/conhecimento");
  await page.getByLabel("Nova categoria").fill("Produtos");
  await page
    .getByRole("button", { name: "Criar categoria", exact: true })
    .click();
  await expect(
    page.getByText("Categoria criada.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Adicionar conteúdo", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Título", { exact: true })
    .fill("Informações confirmadas");
  await dialog
    .getByLabel("Texto confirmado")
    .fill("Nosso atendimento funciona de segunda a sexta.");
  await dialog
    .getByRole("button", { name: "Salvar conteúdo", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("cell", { name: /Informações confirmadasAtivo/ }),
  ).toBeVisible();
});
test("assumir atendimento pausa IA e salva observação sem enviar mensagem", async ({
  page,
}) => {
  const { calls } = await backend(page);
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  await expect(
    page.getByText("Preciso de ajuda", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Assumir / pausar IA", exact: true })
    .click();
  await expect(
    page.getByText("Controle humano", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Enviar resposta", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Detalhes do contato", exact: true })
    .click();
  await page
    .getByLabel("Nova observação")
    .fill("Contato em atendimento humano.");
  await page
    .getByRole("button", { name: "Salvar observação", exact: true })
    .click();
  await expect(
    page
      .locator(".internal-note")
      .filter({ hasText: "Contato em atendimento humano." }),
  ).toBeVisible();
  expect(
    calls.some(
      (c) => c.name === "take_conversation" && c.body.desired === "human",
    ),
  ).toBe(true);
  expect(calls.some((c) => c.name === "enqueue_reply")).toBe(false);
});
test("campanha salva rascunho persistente e não inicia disparos", async ({
  page,
}) => {
  const { calls } = await backend(page);
  await page.goto("/campanhas/nova");
  await page.getByLabel("Nome da campanha").fill("Campanha auditada");
  await page.getByLabel(/Contato autorizado/).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Número oficial", exact: true })
    .selectOption(connection);
  await page
    .getByRole("combobox", { name: "Template aprovado", exact: true })
    .selectOption(template);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("button", { name: "Salvar campanha como rascunho", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Rascunho salvo com sucesso",
      exact: true,
    }),
  ).toBeVisible();
  await page.goto("/campanhas");
  await expect(
    page.getByRole("cell", { name: "Campanha auditada", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ativar envio", exact: true }).click();
  const activation = page.getByRole("dialog", {
    name: "Ativar campanha salva",
  });
  await expect(
    activation.getByText(/A liberação de campanhas não pôde ser confirmada/),
  ).toBeVisible();
  await expect(
    page.getByText(/O envio de campanhas está desativado/),
  ).toBeVisible();
  await expect(
    activation.getByRole("button", { name: "Confirmar ativação agora" }),
  ).toBeDisabled();
  expect(calls.filter((c) => c.name === "save_campaign")).toHaveLength(1);
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
});
test("automações criam, editam e excluem regras persistentes", async ({
  page,
}) => {
  await backend(page);
  await page.goto("/automacoes");
  await page.getByRole("button", { name: "Nova regra", exact: true }).click();
  await page.getByLabel("Nome da regra").fill("Pausar no pedido humano");
  await page
    .getByRole("combobox", { name: "Gatilho", exact: true })
    .selectOption("human_requested");
  await page.getByLabel("Ativar regra").check();
  await page.getByRole("button", { name: "Salvar regra", exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole("cell", { name: "Pausar no pedido humano", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Editar Pausar no pedido humano",
      exact: true,
    })
    .click();
  await page.getByLabel("Nome da regra").fill("Encaminhar para equipe");
  await page.getByRole("button", { name: "Salvar regra", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("button", {
      name: "Excluir Encaminhar para equipe",
      exact: true,
    })
    .click();
  await expect(
    page.getByText("Nenhuma regra cadastrada", { exact: true }),
  ).toBeVisible();
});
test("atendente não recebe controles de administração de agentes", async ({
  page,
}) => {
  await backend(page, "attendant");
  await page.goto("/agentes");
  await expect(
    page.getByRole("button", { name: "Novo agente", exact: true }),
  ).toBeDisabled();
});

test("novos módulos cabem no celular com a navegação recolhida", async ({
  page,
}) => {
  await backend(page);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of [
    "/conversas",
    "/agentes",
    "/conhecimento",
    "/automacoes",
    "/relatorios",
    "/integracoes",
  ]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    const sizes = await page.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
    }));
    expect(sizes.scroll, `largura em ${path}`).toBeLessThanOrEqual(sizes.width);
  }
});

test("supervisor gerencia agentes mas não altera credenciais administrativas", async ({
  page,
}) => {
  await backend(page, "supervisor");
  await page.goto("/agentes");
  await expect(
    page.getByRole("button", { name: "Novo agente", exact: true }),
  ).toBeEnabled();
  await page.goto("/numeros");
  await expect(
    page.getByRole("button", { name: "Conectar Meta Cloud", exact: true }),
  ).toBeDisabled();
  await page.goto("/integracoes");
  await expect(
    page.locator(
      'input[name="api_key"],input[name="app_secret"],input[name="verify_token"]',
    ),
  ).toHaveCount(0);
});

test("Evolution 2.3.7: teste usa credenciais do backend sem campos secretos no painel", async ({
  page,
}) => {
  const { calls } = await backend(page);
  await page.goto("/numeros");
  await page
    .getByRole("button", { name: "Testar Evolution", exact: true })
    .click();
  await expect(
    page.getByText("Evolution 2.3.7: autenticação validada."),
  ).toBeVisible();
  expect(calls.find((c) => c.name === "evolution.test")?.body).toEqual({
    action: "evolution.test",
    organization_id: org,
  });
  await page
    .getByRole("button", { name: "Conectar Meta Cloud", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("input")).toHaveCount(3);
  await expect(dialog.locator('input[name="waba_id"]')).toBeVisible();
  await expect(dialog.locator('input[name="phone_number_id"]')).toBeVisible();
  await dialog.locator('input[name="name"]').fill("Número da empresa");
  await dialog.locator('input[name="waba_id"]').fill("987654");
  await dialog.locator('input[name="phone_number_id"]').fill("123456");
  await dialog.getByRole("button", { name: "Validar e salvar" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Configure a integração antes de continuar." }),
  ).toBeVisible();
  expect(calls.find((c) => c.name === "meta.connect")?.body).not.toHaveProperty(
    "access_token",
  );
  await page.keyboard.press("Escape");
  await page.goto("/integracoes");
  await expect(
    page.locator(
      'input[type="password"],input[name="api_key"],input[name="access_token"],input[name="app_secret"],input[name="verify_token"]',
    ),
  ).toHaveCount(0);
  await expect(
    page.getByText("Este painel não recebe nem exibe credenciais.", {
      exact: false,
    }),
  ).toBeVisible();
});

test("Meus números cria empresa na própria tela, salva cadastro pendente e mantém após recarregar", async ({
  page,
}) => {
  const { calls, tables } = await backend(page, "admin", true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/numeros");
  await expect(
    page.getByRole("button", { name: "Conectar Meta Cloud", exact: true }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Conectar Meta Cloud", exact: true })
    .click();
  await expect(
    page.getByLabel("Nome da empresa", { exact: true }),
  ).toBeFocused();
  await page
    .getByLabel("Nome da empresa", { exact: true })
    .fill("Empresa operacional");
  await page
    .getByRole("button", { name: "Criar empresa e continuar", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/numeros/);
  await dialog
    .getByLabel("Nome do número", { exact: true })
    .fill("Atendimento oficial");
  await dialog.getByLabel("Phone Number ID", { exact: true }).fill("123456");
  await dialog.getByLabel("WABA ID", { exact: true }).fill("987654");
  await dialog
    .getByRole("button", { name: "Salvar cadastro", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page
      .locator(".connection-card")
      .getByText("Aguardando validação", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".connection-card")).toContainText("987654");
  await expect(page.locator(".connection-card")).toContainText("123456");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.reload();
  await expect(page.locator(".workspace-copy")).toContainText(
    "Empresa operacional",
  );
  await expect(page.locator(".connection-card")).toContainText(
    "Atendimento oficial",
  );
  await page
    .getByRole("button", {
      name: "Configurar identificadores Meta",
      exact: true,
    })
    .click();
  await dialog
    .getByRole("button", { name: "Validar e salvar", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Configure a integração antes de continuar.",
  );
  await expect(dialog.getByLabel("WABA ID", { exact: true })).toHaveValue(
    "987654",
  );
  expect(tables.connections[0].status).toBe("unverified");
  expect(calls.filter((c) => c.name === "create_organization")).toHaveLength(1);
  expect(calls.find((c) => c.name === "meta.draft")?.body).not.toHaveProperty(
    "access_token",
  );
  expect(calls.some((c) => /send|prepare|worker/.test(c.name))).toBe(false);
});

test("campanha com imagem faz upload privado, mostra prévia e salva referência sem enviar", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  (tables.templates[0].components as RecordData[]).unshift({
    type: "HEADER",
    format: "IMAGE",
  });
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7XcAAAAASUVORK5CYII=",
    "base64",
  );
  await page.route("https://example.test/header.png", (route) =>
    route.fulfill({ body: png, contentType: "image/png" }),
  );
  await page.goto("/campanhas/nova");
  await page.getByLabel("Nome da campanha").fill("Imagem oficial de teste");
  await page.getByLabel(/Contato autorizado/).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Número oficial", exact: true })
    .selectOption(connection);
  await page
    .getByRole("combobox", { name: "Template aprovado", exact: true })
    .selectOption(template);
  await expect(
    page.getByRole("button", { name: "Continuar", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("Imagem do cabeçalho", { exact: false })
    .setInputFiles({ name: "header.png", mimeType: "image/png", buffer: png });
  await expect(
    page.getByText("Imagem pronta para esta campanha.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Prévia da imagem do template" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("button", { name: "Salvar campanha como rascunho", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Rascunho salvo com sucesso",
      exact: true,
    }),
  ).toBeVisible();
  expect(
    calls.find((c) => c.name === "save_campaign")?.body.variables_data,
  ).toMatchObject({
    HEADER_MEDIA_ASSET: "99999999-9999-4999-8999-999999999999",
  });
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
});

test("campanha mostra erro de faturamento retornado pela Meta sem permitir reenvio automático", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  const id = crypto.randomUUID();
  tables.campaigns = [
    {
      id,
      organization_id: org,
      name: "Teste com bloqueio Meta",
      status: "completed",
      connection_id: connection,
      template_id: template,
      created_at: "2026-01-01T00:00:00Z",
    },
  ];
  tables.campaign_recipients = [
    {
      id: crypto.randomUUID(),
      organization_id: org,
      campaign_id: id,
      contact_id: contact,
      status: "failed",
      delivery_error_code: 131042,
    },
  ];
  await page.goto("/campanhas");
  await page.getByRole("button", { name: "Detalhes", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Meta 131042" }),
  ).toContainText("forma de pagamento");
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
});

test("chat permite resposta manual com campanhas bloqueadas e impede envio fora de 24 horas", async ({
  page,
}) => {
  const { tables, calls } = await backend(page, "admin", false, true);
  tables.conversations[0].control = "human";
  tables.conversations[0].assigned_to = user;
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  const field = page.getByLabel("Resposta ao cliente");
  await expect(field).toBeEnabled();
  await field.fill("Resposta manual de teste");
  await page
    .getByRole("button", { name: "Enviar resposta", exact: true })
    .click();
  await expect(field).toHaveValue("");
  expect(calls.filter((c) => c.name === "enqueue_reply")).toHaveLength(1);
  expect(calls.find((c) => c.name === "enqueue_reply")?.body).toMatchObject({
    org,
    conversation,
    text_body: "Resposta manual de teste",
    expected_version: 0,
  });
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
  tables.conversations[0].last_customer_message_at = new Date(
    Date.now() - 25 * 3600000,
  ).toISOString();
  await page.reload();
  await expect(field).toBeDisabled();
  await expect(page.getByText(/Janela de 24 horas encerrada/)).toBeVisible();
});

test("campanha importa sua base, reutiliza contatos e organiza leads por campanha após recarregar", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  tables.contacts.push({
    id: crypto.randomUUID(),
    organization_id: org,
    created_at: new Date().toISOString(),
    name: "Fora da base",
    phone: "+5511666666666",
  });
  await page.goto("/campanhas/nova");
  await page.getByLabel("Nome da campanha").fill("Campanha da feira");
  await page
    .getByRole("button", {
      name: "Importar lista para esta campanha",
      exact: true,
    })
    .click();
  await page.getByLabel("Selecionar planilha").setInputFiles({
    name: "leads-feira.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "nome,telefone,email\nContato atualizado,+5511999999999,novo@example.com\nLead da feira,+5511888888888,feira@example.com\nRepetido,+5511888888888,feira@example.com",
    ),
  });
  await expect(page.getByLabel("Nome da lista importada")).toHaveValue(
    "Base · Campanha da feira",
  );
  await page
    .getByRole("button", { name: "Importar contatos válidos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Leads da base selecionada" }),
  ).toBeVisible();
  await expect(page.getByText("2 selecionados", { exact: true })).toBeVisible();
  await expect(page.getByText("Fora da base", { exact: true })).toHaveCount(0);
  expect(tables.contacts).toHaveLength(3);
  expect(tables.contacts.find((c) => c.id === contact)?.name).toBe(
    "Contato autorizado",
  );
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Número oficial", exact: true })
    .selectOption(connection);
  await page
    .getByRole("combobox", { name: "Template aprovado", exact: true })
    .selectOption(template);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("button", { name: "Salvar campanha como rascunho", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Rascunho salvo com sucesso",
      exact: true,
    }),
  ).toBeVisible();
  expect(
    calls.find((c) => c.name === "save_campaign")?.body.audience_list,
  ).toBe(tables.contact_lists[0].id);
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
  await page.goto("/contatos");
  await page.getByRole("button", { name: "Campanhas", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Abrir leads de Campanha da feira",
      exact: true,
    })
    .click();
  await expect(page.getByText("Lead da feira", { exact: true })).toBeVisible();
  await expect(page.getByText("Fora da base", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Lead da feira", { exact: true })).toBeVisible();
  await page.getByPlaceholder("Buscar nesta base").fill("Lead da feira");
  await expect(
    page.getByText("Contato autorizado", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Listas importadas", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: "Abrir leads de Base · Campanha da feira",
      exact: true,
    })
    .click();
  await expect(page.getByText("Lead da feira", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(391);
  await page.screenshot({
    path: "test-results/campaign-audience-mobile.png",
    fullPage: true,
  });
});

test("importação XLSX grava lista, e-mail e campos personalizados e persiste após recarregar", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  await page.goto("/contatos");
  await page
    .getByRole("button", { name: "Importar contatos", exact: true })
    .click();
  await page
    .getByLabel("Selecionar planilha")
    .setInputFiles("tests/fixtures/contatos.xlsx");
  await page.getByLabel("Nome da lista importada").fill("Base Excel completa");
  await page
    .getByLabel("Importar demais colunas como campos personalizados")
    .check();
  await page
    .getByRole("button", { name: "Importar contatos válidos", exact: true })
    .click();
  await expect(
    page.getByText("Contato importado", { exact: true }),
  ).toBeVisible();
  expect(
    calls.find((c) => c.name === "import_contact_list")?.body.entries,
  ).toEqual([
    {
      name: "Contato importado",
      phone: "+5511987654321",
      email: "teste@example.com",
      custom_fields: { setor: "Comercial" },
    },
  ]);
  expect(tables.contact_lists).toHaveLength(1);
  expect(tables.contact_list_members).toHaveLength(1);
  await page.reload();
  await expect(
    page.getByText("Contato importado", { exact: true }),
  ).toBeVisible();
  expect(
    calls.some(
      (c) => c.name === "campaign.prepare" || c.name === "enqueue_reply",
    ),
  ).toBe(false);
});

test("importador explica cabeçalho inválido e recupera com lista de celulares sem nomes", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  await page.goto("/contatos");
  await page
    .getByRole("button", { name: "Importar contatos", exact: true })
    .click();
  await page.getByLabel("Selecionar planilha").setInputFiles({
    name: "duplicado.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Nome;Nome\nAna;Bia"),
  });
  await expect(page.getByRole("alert")).toContainText("nomes únicos");
  expect(calls.some((c) => c.name === "import_contact_list")).toBe(false);
  await page.getByLabel("Selecionar planilha").setInputFiles({
    name: "celulares.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("11999999999\n11988887777"),
  });
  await expect(page.getByLabel("Coluna de nome", { exact: true })).toHaveValue(
    "",
  );
  await expect(
    page.getByLabel("Coluna de telefone", { exact: true }),
  ).toHaveValue("Telefone");
  await expect(page.getByText("2 válidos", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Importar contatos válidos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "celulares", exact: true }),
  ).toBeVisible();
  expect(tables.contacts).toHaveLength(2);
  expect(tables.contacts.find((c) => c.phone === "+5511988887777")?.name).toBe(
    "+5511988887777",
  );
  expect(tables.contact_list_members).toHaveLength(2);
});

test("campanha importa dados colados do Excel sem depender do seletor de arquivos", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  await page.goto("/campanhas/nova");
  await page.getByLabel("Nome da campanha").fill("Base colada do Excel");
  await page
    .getByRole("button", {
      name: "Importar lista para esta campanha",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Colar dados da planilha", exact: true })
    .click();
  await page
    .getByLabel("Dados copiados da planilha")
    .fill(
      "Nome\tCelular\nContato autorizado\t11999999999\nLead colado\t11988887777",
    );
  await page
    .getByRole("button", { name: "Carregar dados colados", exact: true })
    .click();
  await expect(page.getByText("2 válidos", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Importar contatos válidos", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Leads da base selecionada",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText("2 selecionados", { exact: true })).toBeVisible();
  expect(tables.contact_lists).toHaveLength(1);
  expect(tables.contact_list_members).toHaveLength(2);
  expect(tables.contacts).toHaveLength(2);
  expect(
    calls.some(
      (c) => c.name === "campaign.prepare" || c.name === "enqueue_reply",
    ),
  ).toBe(false);
});

test("área de upload recebe planilha arrastada e salva a lista", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  await page.goto("/contatos");
  await page
    .getByRole("button", { name: "Importar contatos", exact: true })
    .click();
  const data = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    dt.items.add(
      new File(
        ["nome,telefone\nLead arrastado,11988887777"],
        "arrastados.csv",
        { type: "text/csv" },
      ),
    );
    return dt;
  });
  await page
    .locator(".import-drop-target")
    .dispatchEvent("drop", { dataTransfer: data });
  await expect(
    page.getByText("Arquivo selecionado: arrastados.csv", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("1 válidos", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Importar contatos válidos", exact: true })
    .click();
  await expect(page.getByText("Lead arrastado", { exact: true })).toBeVisible();
  expect(tables.contact_lists).toHaveLength(1);
  expect(
    calls.some(
      (c) => c.name === "enqueue_reply" || c.name === "campaign.prepare",
    ),
  ).toBe(false);
});

test("lista recebe contato manual, edição de nome e atualização de planilha sem duplicar ou remarcar excluídos", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  const list = crypto.randomUUID(),
    lead = crypto.randomUUID();
  tables.contacts.push({
    id: lead,
    organization_id: org,
    created_at: new Date().toISOString(),
    name: "Lead antigo",
    phone: "+5511888888888",
    email: "preservado@example.com",
  });
  tables.contact_lists = [
    {
      id: list,
      organization_id: org,
      created_at: new Date().toISOString(),
      name: "Base existente",
    },
  ];
  tables.contact_list_members = [
    {
      id: crypto.randomUUID(),
      organization_id: org,
      list_id: list,
      contact_id: contact,
    },
    {
      id: crypto.randomUUID(),
      organization_id: org,
      list_id: list,
      contact_id: lead,
    },
  ];
  await page.goto("/campanhas/nova");
  await page.getByLabel("Nome da campanha").fill("Campanha atualizada");
  await page
    .getByLabel("Base de leads da campanha", { exact: true })
    .selectOption(list);
  await expect(page.getByText("2 selecionados", { exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: /Contato autorizado/ }).uncheck();
  await page
    .getByRole("button", { name: "Adicionar contato à lista", exact: true })
    .click();
  await page.getByLabel("Nome do contato", { exact: true }).fill("Lead manual");
  await page
    .getByLabel("Telefone com DDD", { exact: true })
    .fill("11977777777");
  await page
    .getByRole("button", { name: "Adicionar à lista", exact: true })
    .click();
  await expect(page.getByText("Lead manual", { exact: true })).toBeVisible();
  await expect(page.getByText("2 selecionados", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /Contato autorizado/ }),
  ).not.toBeChecked();
  await page
    .getByRole("button", { name: "Editar nome de Lead antigo", exact: true })
    .click();
  await page
    .getByLabel("Nome do contato", { exact: true })
    .fill("Nome corrigido");
  await page
    .getByRole("button", { name: "Salvar contato", exact: true })
    .click();
  await expect(page.getByText("Nome corrigido", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Importar atualização", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Colar dados da planilha", exact: true })
    .click();
  await page
    .getByLabel("Dados copiados da planilha")
    .fill(
      "nome\ttelefone\temail\nNome da planilha\t11888888888\t\nLead novo da planilha\t11966666666\t",
    );
  await page
    .getByRole("button", { name: "Carregar dados colados", exact: true })
    .click();
  await expect(
    page.getByLabel(
      "Atualizar nomes e dados preenchidos dos contatos existentes",
    ),
  ).not.toBeChecked();
  await page
    .getByLabel("Atualizar nomes e dados preenchidos dos contatos existentes")
    .check();
  await page
    .getByRole("button", { name: "Aplicar atualização à lista", exact: true })
    .click();
  await expect(
    page.getByText("Lead novo da planilha", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Nome da planilha", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("3 selecionados", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: /Contato autorizado/ }),
  ).not.toBeChecked();
  expect(tables.contact_lists).toHaveLength(1);
  expect(tables.contacts).toHaveLength(4);
  expect(tables.contact_list_members).toHaveLength(4);
  expect(tables.contacts.find((c) => c.id === lead)?.email).toBe(
    "preservado@example.com",
  );
  expect(tables.contact_consents).toHaveLength(1);
  await page.goto(`/contatos?view=lists&audience=${list}`);
  await expect(
    page.getByText("Nome da planilha", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Adicionar contato à lista", exact: true })
    .click();
  await page
    .getByLabel("Nome do contato", { exact: true })
    .fill("Nome final manual");
  await page
    .getByLabel("Telefone com DDD", { exact: true })
    .fill("11888888888");
  await page
    .getByRole("button", { name: "Adicionar à lista", exact: true })
    .click();
  await expect(
    page.getByText("Nome final manual", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Nome final manual", { exact: true }),
  ).toBeVisible();
  expect(tables.contacts).toHaveLength(4);
  expect(tables.contact_list_members).toHaveLength(4);
  expect(
    calls.some(
      (c) => c.name === "enqueue_reply" || c.name === "campaign.prepare",
    ),
  ).toBe(false);
});

async function readyCampaign(page: Page) {
  await page.goto("/campanhas/nova");
  await page.getByLabel("Nome da campanha").fill("Campanha confirmada");
  await page.getByRole("checkbox", { name: /Contato autorizado/ }).check();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Número oficial", exact: true })
    .selectOption(connection);
  await page
    .getByRole("combobox", { name: "Template aprovado", exact: true })
    .selectOption(template);
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
  await page.getByRole("button", { name: "Continuar", exact: true }).click();
}

test("Enviar agora revisa destinatários e só ativa após confirmação explícita", async ({
  page,
}) => {
  const { calls } = await backend(page, "admin", false, false, true);
  await readyCampaign(page);
  await page.getByRole("button", { name: "Enviar agora", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Confirmar envio agora" }),
  ).toBeVisible();
  expect(calls.some((c) => c.name === "campaign.submit")).toBe(false);
  await page
    .getByRole("button", { name: "Voltar à revisão", exact: true })
    .click();
  expect(calls.some((c) => c.name === "campaign.submit")).toBe(false);
  await page.getByRole("button", { name: "Enviar agora", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirmar envio agora", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Campanha na fila de envio",
      exact: true,
    }),
  ).toBeVisible();
  expect(calls.filter((c) => c.name === "campaign.submit")).toHaveLength(1);
  expect(calls.find((c) => c.name === "campaign.submit")?.body).toMatchObject({
    confirmed: true,
    confirmed_count: 1,
    delivery_mode: "now",
    configuration: { scheduled: null },
  });
});

test("Agendar envio valida horário futuro e confirma o agendamento no servidor", async ({
  page,
}) => {
  const { calls } = await backend(page, "admin", false, false, true);
  await readyCampaign(page);
  await page
    .getByRole("button", { name: "Agendar envio", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("futuros");
  expect(calls.some((c) => c.name === "campaign.submit")).toBe(false);
  const future = new Date(Date.now() + 2 * 3600000),
    local = new Date(future.getTime() - future.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  await page.getByLabel("Data e horário do envio", { exact: true }).fill(local);
  await page
    .getByRole("button", { name: "Agendar envio", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar agendamento", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Campanha agendada", exact: true }),
  ).toBeVisible();
  expect(calls.find((c) => c.name === "campaign.submit")?.body).toMatchObject({
    delivery_mode: "schedule",
    configuration: { scheduled: new Date(local).toISOString() },
  });
});

test("zero autorizações impede Enviar agora e mantém o rascunho disponível", async ({
  page,
}) => {
  const { tables, calls } = await backend(page, "admin", false, false, true);
  tables.contact_consents = [];
  await readyCampaign(page);
  await page.getByRole("button", { name: "Enviar agora", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Confirmar envio agora", exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText(
    "Nenhum destinatário autorizado",
  );
  expect(calls.some((c) => c.name === "campaign.submit")).toBe(false);
  await page
    .getByRole("button", { name: "Voltar à revisão", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Salvar campanha como rascunho", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Rascunho salvo com sucesso",
      exact: true,
    }),
  ).toBeVisible();
  expect(calls.some((c) => c.name === "campaign.submit")).toBe(false);
});

test("Ativar envio de rascunho abre confirmação interna e não depende do confirm nativo", async ({
  page,
}) => {
  const { tables, calls } = await backend(page, "admin", false, false, true);
  const id = crypto.randomUUID();
  tables.campaigns = [
    {
      id,
      organization_id: org,
      name: "Rascunho para ativação",
      status: "draft",
      scheduled_at: null,
      created_at: new Date().toISOString(),
    },
  ];
  tables.campaign_recipients = [
    {
      id: crypto.randomUUID(),
      organization_id: org,
      campaign_id: id,
      contact_id: contact,
      status: "pending",
    },
  ];
  let native = false;
  page.on("dialog", async (dialog) => {
    native = true;
    await dialog.dismiss();
  });
  await page.goto("/campanhas");
  await page.getByRole("button", { name: "Ativar envio", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Ativar campanha salva", exact: true }),
  ).toBeVisible();
  expect(native).toBe(false);
  await expect(
    page.getByText(/O envio de campanhas está desativado/),
  ).toHaveCount(0);
  await expect(page.getByText(/Envios habilitados no backend/)).toHaveCount(0);
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
  await page
    .getByRole("button", { name: "Voltar sem ativar", exact: true })
    .click();
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
  await page.getByRole("button", { name: "Ativar envio", exact: true }).click();
  await page
    .getByRole("button", { name: "Confirmar ativação agora", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Ativar envio", exact: true }),
  ).toHaveCount(0);
  expect(calls.filter((c) => c.name === "campaign.prepare")).toHaveLength(1);
});

test("Ativar envio explica zero autorizações e preserva rascunho sem chamada de ativação", async ({
  page,
}) => {
  const { tables, calls } = await backend(page, "admin", false, false, true);
  tables.contact_consents = [];
  const id = crypto.randomUUID();
  tables.campaigns = [
    {
      id,
      organization_id: org,
      name: "Rascunho sem consentimento",
      status: "draft",
      created_at: new Date().toISOString(),
    },
  ];
  tables.campaign_recipients = [
    {
      id: crypto.randomUUID(),
      organization_id: org,
      campaign_id: id,
      contact_id: contact,
      status: "pending",
    },
  ];
  await page.goto("/campanhas");
  await page.getByRole("button", { name: "Ativar envio", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Nenhum contato possui autorização registrada",
  );
  await expect(
    page.getByRole("button", { name: "Confirmar ativação agora", exact: true }),
  ).toBeDisabled();
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
  expect(tables.campaigns[0].status).toBe("draft");
});

test("importação registra autorização declarada com origem e evidência e mantém descadastrados excluídos", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  tables.contact_consents = [];
  tables.opt_outs = [
    { id: crypto.randomUUID(), organization_id: org, contact_id: contact },
  ];
  await page.goto("/campanhas/nova");
  await page
    .getByRole("button", { name: "Importar lista para esta campanha" })
    .click();
  await page.getByLabel("Selecionar planilha").setInputFiles({
    name: "leads-autorizados.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "nome,telefone\nLead com aceite,+5511888888888\nDescadastrado,+5511999999999",
    ),
  });
  const dialog = page.getByRole("dialog", { name: "Importar contatos" });
  const checkbox = dialog.getByLabel(
    "Estes leads já autorizaram receber mensagens pelo WhatsApp",
  );
  await expect(checkbox).not.toBeChecked();
  await checkbox.check();
  await expect(
    dialog.getByRole("button", { name: "Importar contatos válidos" }),
  ).toBeDisabled();
  await dialog.getByLabel("Origem da autorização").fill("Formulário imóveis");
  await dialog
    .getByLabel("Referência da autorização")
    .fill(
      "Campanha janeiro; formulário exemplo.com/leads com aceite para WhatsApp",
    );
  await dialog
    .getByRole("button", { name: "Importar contatos válidos" })
    .click();
  await expect(page.getByText("1 autorizados", { exact: true })).toBeVisible();
  expect(tables.contact_consents).toHaveLength(1);
  expect(tables.contact_consents[0].source).toBe("Formulário imóveis");
  const imported = calls.find(
    (c) => c.name === "import_authorized_contact_list",
  );
  expect(imported?.body.confirmed).toBe(true);
  expect(
    calls.some((c) => ["campaign.submit", "campaign.prepare"].includes(c.name)),
  ).toBe(false);
  await page.goto("/contatos?view=lists");
  await page
    .getByRole("button", { name: /Abrir leads de leads-autorizados/ })
    .click();
  await page.reload();
  await expect(
    page.getByText("Lead com aceite", { exact: true }),
  ).toBeVisible();
});

test("lista existente confirma toda a base além da página e busca sem reativar revogação ou descadastro", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  const list = crypto.randomUUID();
  tables.contact_consents = [];
  tables.contacts = Array.from({ length: 105 }, (_, i) => ({
    id: crypto.randomUUID(),
    organization_id: org,
    name: `Lead ${i + 1}`,
    phone: `+55118888${String(i).padStart(5, "0")}`,
  }));
  tables.contact_lists = [
    {
      id: list,
      organization_id: org,
      name: "Base já importada",
      created_at: new Date().toISOString(),
    },
  ];
  tables.contact_list_members = tables.contacts.map((c) => ({
    id: crypto.randomUUID(),
    organization_id: org,
    list_id: list,
    contact_id: c.id,
  }));
  tables.opt_outs = [
    {
      id: crypto.randomUUID(),
      organization_id: org,
      contact_id: tables.contacts[0].id,
    },
  ];
  tables.contact_consents = [
    {
      id: crypto.randomUUID(),
      organization_id: org,
      contact_id: tables.contacts[1].id,
      revoked_at: new Date().toISOString(),
    },
  ];
  await page.goto(`/contatos?view=lists&audience=${list}`);
  await page.getByPlaceholder("Buscar nesta base").fill("Lead 1");
  await page
    .getByRole("button", {
      name: "Confirmar autorizações da lista",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Confirmar autorizações da lista",
  });
  await expect(
    dialog.getByRole("button", { name: "Registrar autorizações da lista" }),
  ).toBeDisabled();
  expect(calls.some((c) => c.name === "confirm_list_consent")).toBe(false);
  await dialog
    .getByLabel("Estes leads já autorizaram receber mensagens pelo WhatsApp")
    .check();
  await dialog.getByLabel("Origem da autorização").fill("Campanha de leads");
  await dialog
    .getByLabel("Referência da autorização")
    .fill("Formulário de cadastro com aceite para receber WhatsApp");
  await dialog
    .getByRole("button", { name: "Registrar autorizações da lista" })
    .click();
  await expect(dialog.getByRole("status")).toContainText(
    "103 autorizações registradas",
  );
  await expect(dialog.getByRole("status")).toContainText("2 excluídos");
  await expect(dialog.getByRole("status")).toContainText("105");
  await dialog.getByRole("button", { name: "Concluir", exact: true }).click();
  await page.reload();
  expect(tables.contact_consents.filter((c) => !c.revoked_at)).toHaveLength(
    103,
  );
  await page.goto("/campanhas/nova");
  await page
    .getByRole("combobox", { name: "Base de leads da campanha" })
    .selectOption(list);
  await expect(
    page.getByText("103 autorizados", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", {
      name: "Confirmar autorizações da lista",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Confirmar autorizações da lista" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(
    page.getByText("105 selecionados", { exact: true }),
  ).toBeVisible();
  expect(calls.filter((c) => c.name === "confirm_list_consent")).toHaveLength(
    1,
  );
  expect(
    calls.some((c) => ["campaign.submit", "campaign.prepare"].includes(c.name)),
  ).toBe(false);
});

test("campanha salva recebe número manual sem nome, persiste e não duplica nem ativa envio", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  const id = crypto.randomUUID();
  tables.campaigns = [
    {
      id,
      organization_id: org,
      name: "Campanha manual",
      status: "draft",
      created_at: new Date().toISOString(),
    },
  ];
  tables.campaign_recipients = [];
  await page.goto(`/contatos?view=campaigns&audience=${id}`);
  await page
    .getByRole("button", { name: "Adicionar número à campanha", exact: true })
    .click();
  let dialog = page.getByRole("dialog", {
    name: "Adicionar número à campanha",
  });
  await dialog.getByLabel("Telefone com DDD").fill("(11) 98888-7766");
  await dialog
    .getByRole("button", { name: "Adicionar à campanha", exact: true })
    .click();
  await expect(dialog.getByRole("status")).toHaveText(
    "Número adicionado ao rascunho.",
  );
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await page.reload();
  await expect(
    page.getByRole("row").filter({ hasText: "+5511988887766" }),
  ).toHaveCount(1);
  expect(tables.campaign_recipients).toHaveLength(1);
  expect(tables.campaigns[0].status).toBe("draft");
  await page
    .getByRole("button", { name: "Adicionar número à campanha", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "Adicionar número à campanha" });
  await dialog.getByLabel("Telefone com DDD").fill("11988887766");
  await dialog
    .getByRole("button", { name: "Adicionar à campanha", exact: true })
    .click();
  await expect(dialog.getByRole("status")).toContainText(
    "já estava na campanha",
  );
  expect(tables.campaign_recipients).toHaveLength(1);
  expect(
    calls.some((c) => ["campaign.submit", "campaign.prepare"].includes(c.name)),
  ).toBe(false);
  await dialog.getByRole("button", { name: "Concluir" }).click();
  await page.goto("/campanhas");
  await page.getByRole("button", { name: "Detalhes", exact: true }).click();
  await page
    .getByRole("button", { name: "Adicionar número à campanha", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Adicionar número à campanha" }),
  ).toBeVisible();
});

test("campanha concluída informa por que não aceita número novo e atendente não altera rascunho", async ({
  page,
}) => {
  const { tables } = await backend(page, "attendant");
  const id = crypto.randomUUID();
  tables.campaigns = [
    {
      id,
      organization_id: org,
      name: "Finalizada",
      status: "completed",
      created_at: new Date().toISOString(),
    },
  ];
  tables.campaign_recipients = [];
  await page.goto(`/contatos?view=campaigns&audience=${id}`);
  await expect(
    page.getByText(/Campanhas já ativadas preservam seus destinatários/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Adicionar número à campanha",
      exact: true,
    }),
  ).toHaveCount(0);
  tables.campaigns[0].status = "draft";
  await page.reload();
  await expect(
    page.getByRole("button", {
      name: "Adicionar número à campanha",
      exact: true,
    }),
  ).toBeDisabled();
});

test("campanha confirma autorização de todos em lote sem sair da ativação e sem iniciar disparo", async ({
  page,
}) => {
  const { tables, calls } = await backend(page, "admin", false, false, true);
  const id = crypto.randomUUID();
  tables.contact_consents = [];
  const other = crypto.randomUUID();
  tables.contacts.push({
    id: other,
    organization_id: org,
    name: "Fora da campanha",
    phone: "+5511777777777",
  });
  tables.campaigns = [
    {
      id,
      organization_id: org,
      name: "Base confirmada em lote",
      status: "draft",
      created_at: new Date().toISOString(),
    },
  ];
  tables.campaign_recipients = [
    {
      id: crypto.randomUUID(),
      organization_id: org,
      campaign_id: id,
      contact_id: contact,
      status: "pending",
    },
  ];
  await page.goto("/campanhas");
  await page.getByRole("button", { name: "Ativar envio", exact: true }).click();
  await page
    .getByRole("button", {
      name: "Confirmar autorização de todos os destinatários",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Confirmar autorizações da campanha",
  });
  await expect(
    dialog.getByRole("button", { name: "Confirmar para todos", exact: true }),
  ).toBeDisabled();
  expect(calls.some((c) => c.name === "confirm_campaign_consent")).toBe(false);
  await dialog
    .getByLabel(
      "Confirmo que todos estes destinatários já autorizaram receber mensagens pelo WhatsApp.",
    )
    .check();
  await dialog
    .getByRole("button", { name: "Confirmar para todos", exact: true })
    .click();
  await expect(dialog.getByRole("status")).toContainText(
    "1 autorizações registradas",
  );
  await dialog.getByRole("button", { name: "Concluir", exact: true }).click();
  const activation = page.getByRole("dialog", {
    name: "Ativar campanha salva",
  });
  await expect(
    activation.getByRole("button", {
      name: "Confirmar ativação agora",
      exact: true,
    }),
  ).toBeEnabled();
  await activation
    .getByRole("button", { name: "Voltar sem ativar", exact: true })
    .click();
  await page.reload();
  expect(tables.contact_consents.filter((c) => !c.revoked_at)).toHaveLength(1);
  expect(tables.contact_consents.some((c) => c.contact_id === other)).toBe(
    false,
  );
  expect(
    calls.some((c) => ["campaign.submit", "campaign.prepare"].includes(c.name)),
  ).toBe(false);
  expect(tables.campaigns[0].status).toBe("draft");
});

test("nova campanha confirma somente destinatários selecionados com uma declaração sem formulário individual", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  tables.contact_consents = [];
  const outside = crypto.randomUUID();
  tables.contacts.push({
    id: outside,
    organization_id: org,
    name: "Não selecionado",
    phone: "+5511666666666",
  });
  await page.goto("/campanhas/nova");
  await page.getByLabel(/Contato autorizado/).check();
  await page
    .getByRole("button", {
      name: "Confirmar autorização de todos os destinatários",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Confirmar autorizações da campanha",
  });
  await dialog
    .getByLabel(
      "Confirmo que todos estes destinatários já autorizaram receber mensagens pelo WhatsApp.",
    )
    .check();
  await dialog
    .getByRole("button", { name: "Confirmar para todos", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(page.getByText("1 autorizados", { exact: true })).toBeVisible();
  expect(tables.contact_consents).toHaveLength(1);
  expect(tables.contact_consents[0].contact_id).toBe(contact);
  expect(
    calls.find((c) => c.name === "confirm_campaign_consent")?.body.contacts,
  ).toEqual([contact]);
  expect(
    calls.some((c) => ["campaign.submit", "campaign.prepare"].includes(c.name)),
  ).toBe(false);
});

test("visão geral mostra estados reais com destaque, atualiza os cards e organiza a navegação", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  const id = crypto.randomUUID();
  tables.campaigns = [
    {
      id,
      organization_id: org,
      name: "Campanha de demonstração do teste",
      status: "running",
      created_at: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      organization_id: org,
      name: "Campanha programada do teste",
      status: "scheduled",
      created_at: new Date().toISOString(),
    },
  ];
  tables.campaign_recipients = [
    "sent",
    "delivered",
    "read",
    "failed",
    "responded",
  ].map((status) => ({
    id: crypto.randomUUID(),
    organization_id: org,
    campaign_id: id,
    contact_id: contact,
    status,
  }));
  tables.message_queue = ["pending", "pending", "leased", "uncertain"].map(
    (status) => ({
      id: crypto.randomUUID(),
      organization_id: org,
      campaign_id: id,
      status,
    }),
  );
  await page.route("**/rest/v1/contacts?**", async (route) => {
    if (route.request().method() === "HEAD")
      return route.fulfill({
        status: 200,
        body: "",
        headers: {
          "content-range": "0-0/12050",
          "access-control-expose-headers": "content-range",
        },
      });
    return route.fallback();
  });
  await page.setViewportSize({ width: 1600, height: 1150 });
  await page.goto("/");
  await expect(page.locator(".dispatch-hero .highlight-number")).toHaveText(
    "2",
  );
  await expect(
    page
      .locator(".stat-card")
      .filter({ hasText: "Contatos na base" })
      .locator("strong"),
  ).toHaveText("12.050");
  await expect(
    page.locator(".delivery-highlight .highlight-number"),
  ).toHaveText("3");
  await expect(page.locator(".delivery-ring")).toHaveText("60%");
  const pending = page.locator(".diagnostic-card").filter({
    has: page.getByRole("heading", { name: "Na fila", exact: true }),
  });
  await expect(pending.locator("strong")).toHaveText("2");
  await expect(
    page.getByRole("navigation", { name: "CAMPANHAS E AUDIÊNCIA" }),
  ).toBeVisible();
  const menu = page
    .getByRole("navigation", { name: "CAMPANHAS E AUDIÊNCIA" })
    .getByRole("link", { name: "Campanhas", exact: true });
  expect(
    await menu.evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
  ).toBeGreaterThanOrEqual(14);
  await page.screenshot({
    path: "test-results/dashboard-operation-desktop.png",
    fullPage: true,
  });
  tables.message_queue.push({
    id: crypto.randomUUID(),
    organization_id: org,
    status: "pending",
  });
  await page.getByRole("button", { name: "Atualizar visão geral" }).click();
  await expect(pending.locator("strong")).toHaveText("3");
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page.screenshot({
    path: "test-results/dashboard-operation-dark.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".diagnostic-grid")).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  const overflow = await page.evaluate(() => ({
    width: window.innerWidth,
    scroll: document.documentElement.scrollWidth,
    elements: [...document.querySelectorAll("main *,header *,footer *")]
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 12)
      .map((e) => ({
        tag: e.tagName,
        cls: e.className,
        right: e.getBoundingClientRect().right,
        width: e.getBoundingClientRect().width,
      })),
  }));
  await page.screenshot({
    path: "test-results/dashboard-mobile-debug.png",
    fullPage: true,
  });
  expect(overflow.scroll, JSON.stringify(overflow)).toBeLessThanOrEqual(
    overflow.width,
  );
  await page.screenshot({
    path: "test-results/dashboard-operation-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page
    .getByRole("navigation", { name: "ATENDIMENTO E IA" })
    .getByRole("link", { name: "Conversas", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Conversas", exact: true }),
  ).toBeVisible();
  expect(
    calls.some((c) => ["campaign.prepare", "campaign.submit"].includes(c.name)),
  ).toBe(false);
});

test("visão geral mostra indisponibilidade sem inventar zeros quando uma contagem falha", async ({
  page,
}) => {
  await backend(page);
  await page.route("**/rest/v1/message_queue?**", (route) =>
    route.fulfill({
      status: 403,
      json: { message: "Sem permissão para a fila" },
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText(
    "Não foi possível atualizar os indicadores",
  );
  await expect(page.locator(".stat-card > strong")).toHaveText([
    "—",
    "—",
    "—",
    "—",
  ]);
  await expect(page.locator(".dispatch-hero .highlight-number")).toHaveText(
    "—",
  );
});

test("chat mobile abre uma conversa em tela inteira, preserva rascunhos separados e insere emojis sem enviar", async ({
  page,
}) => {
  const { tables, calls } = await backend(page, "admin", false, true);
  tables.conversations[0].control = "human";
  tables.conversations[0].assigned_to = user;
  const secondContact = "88888888-8888-4888-8888-888888888888";
  const secondConversation = "99999999-9999-4999-8999-999999999999";
  tables.contacts.push({
    ...tables.contacts[0],
    id: secondContact,
    name: "Outro atendimento",
    phone: "+5511888888888",
  });
  tables.conversations.push({
    ...tables.conversations[0],
    id: secondConversation,
    contact_id: secondContact,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/conversas");
  await expect(page.getByRole("heading", { name: "Conversas" })).toBeVisible();
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  const field = page.getByLabel("Resposta ao cliente");
  await expect(field).toBeEnabled();
  await expect(page.locator(".chat-conversation-list")).toBeHidden();
  await expect(page.locator(".topbar")).toBeHidden();
  await field.fill("Olá ");
  await page.getByRole("button", { name: "Abrir emojis" }).click();
  await page
    .getByRole("button", { name: "Inserir sorriso", exact: true })
    .click();
  await expect(field).toHaveValue("Olá 😊");
  await field.press("Shift+Enter");
  await field.pressSequentially("Tudo bem?");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.entries(localStorage).some(
          ([key, value]) =>
            key.startsWith("disparai:chat-draft:") &&
            value.includes("Tudo bem?"),
        ),
      ),
    )
    .toBe(true);
  await page.reload();
  await expect(field).toHaveValue("Olá 😊\nTudo bem?");
  await page.getByRole("button", { name: "Voltar para conversas" }).click();
  await page.getByRole("button", { name: /Outro atendimento/ }).click();
  await expect(field).toHaveValue("");
  await field.fill("Rascunho da outra conversa");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.entries(localStorage).some(
          ([key, value]) =>
            key.startsWith("disparai:chat-draft:") &&
            value.includes("Rascunho da outra conversa"),
        ),
      ),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Voltar para conversas" }).click();
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  await expect(field).toHaveValue("Olá 😊\nTudo bem?");
  const layout = await page.evaluate(() => ({
    width: innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
    composerBottom: document
      .querySelector(".chat-message-composer")!
      .getBoundingClientRect().bottom,
    height: innerHeight,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width);
  expect(layout.composerBottom).toBeLessThanOrEqual(layout.height);
  expect(
    calls.filter((c) =>
      ["enqueue_reply", "enqueue_chat_message", "campaign.prepare"].includes(
        c.name,
      ),
    ),
  ).toHaveLength(0);
  await page.screenshot({
    path: "/workspace/scratch/chat-mobile.png",
    fullPage: true,
  });
  await field.press("Enter");
  await expect(field).toHaveValue("");
  expect(calls.filter((c) => c.name === "enqueue_reply")).toHaveLength(1);
  expect(calls.find((c) => c.name === "enqueue_reply")?.body.text_body).toBe(
    "Olá 😊\nTudo bem?",
  );
});

test("chat prepara documento privado, responde com contexto nativo e exige envio explícito", async ({
  page,
}) => {
  const { tables, calls } = await backend(
    page,
    "admin",
    false,
    true,
    false,
    true,
  );
  tables.conversations[0].control = "human";
  tables.conversations[0].assigned_to = user;
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  await page.locator(".chat-bubble").first().hover();
  await page.getByRole("button", { name: "Responder esta mensagem" }).click();
  await expect(page.locator(".chat-reply-preview")).toContainText(
    "Preciso de ajuda",
  );
  await page.getByLabel("Selecionar anexo da conversa").setInputFiles({
    name: "proposta.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 fixture"),
  });
  await expect(page.locator(".chat-attachment-preview")).toContainText(
    "proposta.pdf",
  );
  expect(
    calls.filter(
      (c) =>
        c.name === "storage.chat.upload" || c.name === "enqueue_chat_message",
    ),
  ).toHaveLength(0);
  await page.getByLabel("Resposta ao cliente").fill("Segue a proposta.");
  await page
    .getByRole("button", { name: "Enviar resposta", exact: true })
    .click();
  await expect(page.getByLabel("Resposta ao cliente")).toHaveValue("");
  expect(calls.filter((c) => c.name === "storage.chat.upload")).toHaveLength(1);
  expect(calls.filter((c) => c.name === "chat.media.prepare")).toHaveLength(1);
  expect(calls.filter((c) => c.name === "enqueue_chat_message")).toHaveLength(
    1,
  );
  expect(
    calls.find((c) => c.name === "enqueue_chat_message")?.body,
  ).toMatchObject({
    org,
    conversation,
    asset: "77777777-7777-4777-8777-777777777777",
    reply_to: tables.messages[0].id,
    text_body: "Segue a proposta.",
    reaction_emoji: null,
  });
  await page.getByRole("button", { name: /proposta.pdf/ }).click();
  const download = page.locator(".chat-message-media a");
  await expect(download).toHaveAttribute("download", "proposta.pdf");
  await expect(download).toHaveAttribute("href", /^blob:/);
  expect(
    calls.some(
      (c) => c.name === "campaign.prepare" || c.name === "enqueue_reply",
    ),
  ).toBe(false);
  await page.screenshot({
    path: "/workspace/scratch/chat-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page.screenshot({
    path: "/workspace/scratch/chat-dark.png",
    fullPage: true,
  });
});

test("chat mantém o rascunho após falha e bloqueia anexos inválidos antes do upload", async ({
  page,
}) => {
  const { tables, calls } = await backend(
    page,
    "admin",
    false,
    true,
    false,
    true,
  );
  tables.conversations[0].control = "human";
  tables.conversations[0].assigned_to = user;
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  await page.getByLabel("Selecionar anexo da conversa").setInputFiles({
    name: "pagina.html",
    mimeType: "text/html",
    buffer: Buffer.from("<html>"),
  });
  await expect(
    page.getByText(
      "Use JPG, PNG, PDF, Office, TXT, MP3, OGG/Opus, M4A ou MP4.",
    ),
  ).toBeVisible();
  expect(calls.some((c) => c.name === "storage.chat.upload")).toBe(false);
  await page.route("**/rest/v1/rpc/enqueue_chat_message", (route) =>
    route.fulfill({
      status: 409,
      json: { message: "Conversa assumida por outro atendente." },
    }),
  );
  const field = page.getByLabel("Resposta ao cliente");
  await field.fill("Não perder este rascunho");
  await page
    .getByRole("button", { name: "Enviar resposta", exact: true })
    .click();
  await expect(
    page.getByText("Conversa assumida por outro atendente."),
  ).toBeVisible();
  await expect(field).toHaveValue("Não perder este rascunho");
  await expect(
    page.getByRole("button", { name: "Enviar resposta", exact: true }),
  ).toBeEnabled();
});

test("chat envia reação nativa somente ao clicar e informa permissão de microfone negada", async ({
  page,
}) => {
  const { tables, calls } = await backend(
    page,
    "admin",
    false,
    true,
    false,
    true,
  );
  tables.conversations[0].control = "human";
  tables.conversations[0].assigned_to = user;
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: () => Promise.reject(new Error("Permissão do microfone negada.")),
    });
  });
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  await page.locator(".chat-bubble").first().hover();
  await page.getByRole("button", { name: "Reagir à mensagem" }).click();
  expect(calls.filter((c) => c.name === "enqueue_chat_message")).toHaveLength(
    0,
  );
  await page
    .locator(".chat-reaction-picker")
    .getByRole("button", { name: "👍", exact: true })
    .click();
  await expect
    .poll(() => calls.filter((c) => c.name === "enqueue_chat_message").length)
    .toBe(1);
  expect(
    calls.find((c) => c.name === "enqueue_chat_message")?.body,
  ).toMatchObject({
    conversation,
    reply_to: tables.messages[0].id,
    reaction_emoji: "👍",
    asset: null,
  });
  await page.getByRole("button", { name: "Gravar áudio" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Permissão do microfone negada.",
  );
  await page.getByRole("button", { name: "Cancelar gravação" }).click();
  await expect(page.getByLabel("Resposta ao cliente")).toBeEnabled();
  expect(
    calls.some(
      (c) => c.name === "storage.chat.upload" || c.name === "campaign.prepare",
    ),
  ).toBe(false);
});

test("chat grava voz em MP3, permite ouvir antes de enviar e encerra o microfone ao cancelar", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { tables, calls } = await backend(
    page,
    "admin",
    false,
    true,
    false,
    true,
  );
  tables.conversations[0].control = "human";
  tables.conversations[0].assigned_to = user;
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const ctx = new AudioContext();
        const source = ctx.createConstantSource();
        source.offset.value = 0;
        const destination = ctx.createMediaStreamDestination();
        source.connect(destination);
        source.start();
        for (const track of destination.stream.getTracks()) {
          const stop = track.stop.bind(track);
          let stopped = false;
          track.stop = () => {
            if (stopped) return;
            stopped = true;
            stop();
            void ctx.close().catch(() => {});
            sessionStorage.setItem("chat-test-track-stopped", "yes");
          };
        }
        return destination.stream;
      },
    });
  });
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  await page.getByRole("button", { name: "Gravar áudio" }).click();
  await expect(
    page.getByRole("region", { name: "Gravador de áudio" }),
  ).toContainText("0:01");
  await page.getByRole("button", { name: "Concluir gravação" }).click();
  await expect(page.locator(".chat-attachment-preview")).toContainText(
    /audio-.*\.mp3/,
  );
  await expect(page.locator(".chat-attachment-preview audio")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("chat-test-track-stopped")),
    )
    .toBe("yes");
  expect(
    calls.some(
      (c) =>
        c.name === "storage.chat.upload" || c.name === "enqueue_chat_message",
    ),
  ).toBe(false);
  await page.getByRole("button", { name: "Remover anexo" }).click();
  await page.getByRole("button", { name: "Gravar áudio" }).click();
  await expect(
    page.getByRole("button", { name: "Concluir gravação" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Cancelar gravação" }).click();
  await expect(page.getByLabel("Resposta ao cliente")).toBeEnabled();
  await expect(page.locator(".chat-attachment-preview")).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(
    calls.some(
      (c) =>
        c.name === "storage.chat.upload" || c.name === "enqueue_chat_message",
    ),
  ).toBe(false);
});

test("caixa de entrada oculta disparos sem resposta por padrão, alterna a visão e preserva a escolha", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  const lead = "88888888-8888-4888-8888-888888888888";
  tables.contacts.push({
    ...tables.contacts[0],
    id: lead,
    name: "Lead sem resposta",
  });
  tables.conversations.push({
    ...tables.conversations[0],
    id: "99999999-9999-4999-8999-999999999999",
    contact_id: lead,
    last_customer_message_at: null,
    unread_count: 0,
  });
  await page.goto("/conversas");
  const replied = page.getByRole("button", {
    name: "Com resposta",
    exact: true,
  });
  const all = page.getByRole("button", {
    name: "Todas / disparos",
    exact: true,
  });
  await expect(replied).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: /Contato autorizado/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Lead sem resposta/ }),
  ).toHaveCount(0);
  await all.click();
  await expect(
    page.getByRole("button", { name: /Lead sem resposta/ }),
  ).toBeVisible();
  await page.reload();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: /Lead sem resposta/ }),
  ).toBeVisible();
  await replied.click();
  await expect(
    page.getByRole("button", { name: /Lead sem resposta/ }),
  ).toHaveCount(0);
  tables.conversations[1].last_customer_message_at = new Date().toISOString();
  await page
    .getByRole("button", { name: "Atualizar conversas", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Lead sem resposta/ }),
  ).toBeVisible();
  expect(
    calls.some((c) =>
      ["enqueue_reply", "enqueue_chat_message", "campaign.prepare"].includes(
        c.name,
      ),
    ),
  ).toBe(false);
});

test("histórico mostra texto, variáveis, imagem privada e botões da campanha sem renovar backend nem enviar mensagens", async ({
  page,
}) => {
  const { tables, calls } = await backend(page);
  const asset = "77777777-7777-4777-8777-777777777777";
  const campaign = "88888888-8888-4888-8888-888888888888";
  const path = `${org}/campaigns/99999999-9999-4999-8999-999999999999.png`;
  tables.templates[0].components = [
    { type: "HEADER", format: "IMAGE" },
    { type: "BODY", text: "Olá {{1}}! Conheça nosso lote na Zona Sul." },
    { type: "FOOTER", text: "Cazza Imóveis" },
    {
      type: "BUTTONS",
      buttons: [
        { type: "QUICK_REPLY", text: "Tenho interesse" },
        { type: "URL", text: "Ver oferta", url: "https://example.com/oferta" },
      ],
    },
  ];
  tables.campaigns = [
    {
      id: campaign,
      organization_id: org,
      name: "Lote Zona Sul",
      variables: { BODY_1: "Ana", HEADER_MEDIA_ASSET: asset },
    },
  ];
  tables.campaign_media = [
    { id: asset, organization_id: org, storage_path: path },
  ];
  tables.messages = [
    {
      ...tables.messages[0],
      direction: "outbound",
      type: "template",
      status: "delivered",
      content: { template_id: template, campaign_id: campaign },
    },
  ];
  const imageReads: string[] = [];
  await page.route("**/storage/v1/object/**", (route) => {
    expect(route.request().method()).toBe("GET");
    expect(route.request().url()).toContain(path);
    expect(route.request().headers().authorization).toBe(
      "Bearer e2e-access-token",
    );
    imageReads.push(route.request().url());
    return route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aY1sAAAAASUVORK5CYII=",
        "base64",
      ),
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  await expect(
    page.getByText("Olá Ana! Conheça nosso lote na Zona Sul.", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".chat-template-footer")).toHaveText(
    "Cazza Imóveis",
  );
  await expect(
    page.getByText("Tenho interesse", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver oferta" })).toHaveAttribute(
    "href",
    "https://example.com/oferta",
  );
  const image = page.getByRole("img", { name: "Imagem da campanha enviada" });
  await expect(image).toHaveAttribute("src", /^blob:/);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await expect(
    page.getByText("Template oficial enviado", { exact: true }),
  ).toHaveCount(0);
  expect(imageReads).toHaveLength(1);
  expect(
    calls.some((c) =>
      [
        "media.prepare",
        "chat.media.prepare",
        "enqueue_reply",
        "enqueue_chat_message",
        "campaign.prepare",
      ].includes(c.name),
    ),
  ).toBe(false);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "/workspace/scratch/template-history-mobile.png",
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.getByText("Olá Ana! Conheça nosso lote na Zona Sul.", { exact: true }),
  ).toBeVisible();
});

test("resposta manual sai pelo caminho imediato após persistir, sem esperar cron nem bloquear a próxima digitação", async ({
  page,
}) => {
  const { tables, calls } = await backend(
    page,
    "admin",
    false,
    true,
    false,
    false,
    true,
  );
  tables.conversations[0].control = "human";
  tables.conversations[0].assigned_to = user;
  let release!: () => void;
  const released = new Promise<void>((r) => {
    release = r;
  });
  const dispatches: RecordData[] = [];
  await page.route("**/functions/v1/operations", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action !== "chat.dispatch") return route.fallback();
    expect(tables.messages.some((m) => m.id === body.message_id)).toBe(true);
    dispatches.push(body);
    await released;
    return route.fulfill({
      json: { message_id: body.message_id, status: "sent" },
    });
  });
  await page.goto("/conversas");
  await page.getByRole("button", { name: /Contato autorizado/ }).click();
  const field = page.getByLabel("Resposta ao cliente");
  await field.fill("Resposta sem espera de minuto");
  await page
    .getByRole("button", { name: "Enviar resposta", exact: true })
    .click();
  await expect.poll(() => dispatches.length).toBe(1);
  await expect(field).toBeEnabled();
  await expect(field).toHaveValue("");
  await expect(
    page
      .locator(".chat-bubble")
      .filter({ hasText: "Resposta sem espera de minuto" }),
  ).toContainText("Na fila");
  await field.fill("Próxima resposta em digitação");
  expect(calls.filter((c) => c.name === "enqueue_reply")).toHaveLength(1);
  expect(calls.some((c) => c.name === "campaign.prepare")).toBe(false);
  release();
  await expect(field).toHaveValue("Próxima resposta em digitação");
});

test("identidade Dispare360 mantém identificação legível, menu compacto e superfícies discretas em desktop, escuro e mobile", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { calls } = await backend(page);
  await page.goto("/");
  await expect(page).toHaveTitle("Visão geral · Dispare360°");
  const logo = page.locator(".sidebar .brand-logo");
  await expect(logo).toBeVisible();
  await expect(logo).toContainText("Dispare360°");
  await expect(page.locator(".dispatch-hero")).toBeVisible();
  await expect(page.locator(".page-head .btn-primary")).toBeVisible();
  const layout = await page.evaluate(() => ({
    sidebarRight: document.querySelector(".sidebar")!.getBoundingClientRect()
      .right,
    mainLeft: document.querySelector(".app-main")!.getBoundingClientRect().left,
  }));
  expect(layout.mainLeft).toBeGreaterThanOrEqual(layout.sidebarRight - 1);
  const visual = await page.evaluate(() => ({
    sidebar: getComputedStyle(document.querySelector(".sidebar")!)
      .backgroundImage,
    button: getComputedStyle(document.querySelector(".page-head .btn-primary")!)
      .backgroundColor,
    hero: getComputedStyle(document.querySelector(".dispatch-hero")!)
      .backgroundImage,
  }));
  expect(visual.button).toBe("rgb(22, 179, 100)");
  expect(visual.hero).toBe("none");
  await page.screenshot({
    path: "/workspace/scratch/dispare-brand-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Recolher menu" }).click();
  await expect(page.locator(".sidebar .brand-fallback-full")).toBeHidden();
  await expect(page.locator(".sidebar .brand-fallback-compact")).toHaveText(
    "Di360°",
  );
  await page.getByRole("button", { name: "Expandir menu" }).click();
  await expect(logo).toBeVisible();
  await logo.scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page.screenshot({
    path: "/workspace/scratch/dispare-brand-dark.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await expect(logo).toBeVisible();
  await logo.scrollIntoViewIfNeeded();
  const bounds = await logo.boundingBox();
  expect(bounds!.width).toBeLessThan(260);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "/workspace/scratch/dispare-brand-mobile.png",
    fullPage: true,
  });
  expect(
    calls.some((c) =>
      [
        "enqueue_reply",
        "chat.dispatch",
        "campaign.submit",
        "campaign.prepare",
      ].includes(c.name),
    ),
  ).toBe(false);
});

for (const viewport of [
  { label: "desktop", width: 1440, height: 900 },
  { label: "mobile", width: 390, height: 844 },
]) {
  test(`marca oficial em todas as páginas existentes — ${viewport.label}`, async ({
    page,
  }) => {
    const { calls } = await backend(page);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const routes = [
      "/",
      "/campanhas",
      "/campanhas/nova",
      "/contatos",
      "/conversas",
      "/numeros",
      "/templates",
      "/agentes",
      "/conhecimento",
      "/automacoes",
      "/relatorios",
      "/integracoes",
      "/configuracoes",
    ];
    for (const path of routes) {
      await page.goto(path);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page).toHaveTitle(/ · Dispare360°$/);
      expect(await page.locator("body").innerText()).not.toMatch(
        /\bDisparAI\b/i,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const primaries = page.locator("main .btn-primary:visible");
      if (await primaries.count()) {
        const colors = await primaries.first().evaluate((e) => ({
          background: getComputedStyle(e).backgroundColor,
          text: getComputedStyle(e).color,
        }));
        expect(colors.background).toBe("rgb(22, 179, 100)");
        expect(colors.text).toBe("rgb(5, 46, 24)");
      }
    }
    await page.goto("/integracoes");
    await page.screenshot({
      path: `/workspace/scratch/official-brand-${viewport.label}.png`,
      fullPage: true,
    });
    expect(
      calls.some((c) =>
        [
          "enqueue_reply",
          "enqueue_chat_message",
          "chat.dispatch",
          "campaign.submit",
          "campaign.prepare",
        ].includes(c.name),
      ),
    ).toBe(false);
  });
}
