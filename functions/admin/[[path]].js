// Serve the built React-Admin single-page app at /admin/* without a _redirects loop.
// Static files (JS, CSS, images) come from public/admin/; every other admin path gets index.html.

export async function onRequest(context) {
  const { request, env } = context;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/admin") {
    return Response.redirect(new URL("/admin/", url).toString(), 308);
  }

  const last = path.split("/").pop() || "";
  const isAsset = path.startsWith("/admin/assets/") || (last.includes(".") && last !== "index.html");
  if (isAsset) {
    if (!env.ASSETS) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(request);
  }

  const indexUrl = new URL("/admin/index.html", url);
  const assetResponse = env.ASSETS
    ? await env.ASSETS.fetch(new Request(indexUrl.toString(), { method: "GET", headers: request.headers }))
    : null;
  if (!assetResponse || !assetResponse.ok) {
    return new Response(
      "<!doctype html><meta charset=\"utf-8\"><title>Admin</title><body style=\"font-family:system-ui;background:#0b0b0b;color:#f3ead8;padding:40px\"><h1>Admin is not built yet</h1><p>Run <code>npm run build:admin</code> and deploy again.</p></body>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } }
    );
  }
  const headers = new Headers(assetResponse.headers);
  headers.set("Cache-Control", "no-cache");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(assetResponse.body, { status: 200, headers });
}
