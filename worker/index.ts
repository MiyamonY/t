export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      // D1 に接続できることを確認する
      const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
      return Response.json({ db: row?.ok === 1 });
    }

    return new Response(null, { status: 404 });
  },
} satisfies ExportedHandler<Env>;
