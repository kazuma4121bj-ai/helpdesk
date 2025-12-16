// Netlify Function: /.netlify/functions/ask
// Forwards helpdesk questions to a Teams Workflows webhook.
// Env:
//   TEAMS_WORKFLOW_WEBHOOK_URL = Teams Workflows HTTP POST URL

export default async (req, context) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, message: "Method Not Allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const url = Netlify.env.get("TEAMS_WORKFLOW_WEBHOOK_URL");
  if (!url) {
    return new Response(JSON.stringify({ ok: false, message: "Server not configured (TEAMS_WORKFLOW_WEBHOOK_URL)" }), {
      status: 500,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  let body = {};
  try { body = await req.json(); } catch {}

  const title = (body.title ?? "").toString().trim().slice(0, 200);
  const category = (body.category ?? "").toString().trim().slice(0, 80);
  const detail = (body.body ?? "").toString().trim().slice(0, 4000);
  const pageUrl = (body.pageUrl ?? "").toString().trim().slice(0, 500);

  if (!title || !category) {
    return new Response(JSON.stringify({ ok: false, message: "title and category are required" }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  // Note: This version does not have Microsoft SSO identity.
  const payload = {
    type: "helpdesk_question",
    title,
    category,
    detail,
    pageUrl,
    createdAt: new Date().toISOString(),
    requester: {
      userDetails: "unknown (no SSO)",
      userId: "",
      identityProvider: "",
      roles: [],
    },
  };

  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!r.ok) {
      const t = await r.text().catch(() => "");
      return new Response(JSON.stringify({ ok: false, message: "Failed to post to Teams workflow", detail: `${r.status} ${t}`.slice(0, 400) }), {
        status: 502,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    return new Response(JSON.stringify({ ok: true, message: "送信しました（Teamsチャンネルへ通知しました）" }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, message: "Teams workflow call error", detail: (e?.message || String(e)).slice(0, 400) }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
};
