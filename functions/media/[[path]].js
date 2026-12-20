// GET /media/<key> — serve product images from R2 with immutable caching.

const KEY_RE = /^products\/[a-z0-9-]+\.(jpg|jpeg|png|webp)$/;

const MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function onRequestGet({ params, env }) {
  const parts = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
  const key = parts.map((p) => decodeURIComponent(String(p))).join("/");
  if (!KEY_RE.test(key)) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!env.MEDIA) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const object = await env.MEDIA.get(key);
  if (!object) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const ext = key.slice(key.lastIndexOf(".") + 1).toLowerCase();
  const headers = new Headers();
  headers.set("Content-Type", object.httpMetadata?.contentType || MIME[ext] || "application/octet-stream");
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");
  if (object.httpEtag) headers.set("ETag", object.httpEtag);
  return new Response(object.body, { status: 200, headers });
}
