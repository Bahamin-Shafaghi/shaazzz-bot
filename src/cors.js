export const allowedOrigins = new Set([
  "https://shaazzz.ir",
  "https://www.shaazzz.ir",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);

export function response(origin, status, body, headers = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Vary", "Origin");
  if (allowedOrigins.has(origin)) responseHeaders.set("Access-Control-Allow-Origin", origin);
  if (body !== null) responseHeaders.set("Content-Type", "application/json");
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: responseHeaders });
}
