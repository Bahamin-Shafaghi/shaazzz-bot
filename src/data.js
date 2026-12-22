import { allowedOrigins, response } from "./cors.js";
import * as editor from "./edit.js";

export async function handleData(request, bot, files) {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) return response(origin, 403, { ok: false, error: "مبدأ مجاز نیست" });
  if (request.method === "OPTIONS") {
    return response(origin, 204, null, {
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
  }
  if (request.method !== "GET") return response(origin, 405, { ok: false, error: "روش مجاز نیست" });

  const editable = editor.editableFiles(await bot.records());
  return response(origin, 200, {
    national: files.national,
    ioi: files.ioi,
    history: files.history,
    extra: editable.extra,
    medals: editable.medals,
  }, { "Cache-Control": "public, max-age=60" });
}
