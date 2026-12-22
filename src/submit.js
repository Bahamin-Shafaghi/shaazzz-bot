import { EXTRA_FIELDS, MEDAL_TEXTS } from "./consts.js";
import * as editor from "./edit.js";
import * as utils from "./utils.js";

const allowedOrigins = new Set([
  "https://shaazzz.ir",
  "https://www.shaazzz.ir",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);
const HOUR = 60 * 60 * 1000;
const MAX_SUBMISSIONS = 5;

function response(origin, status, body, headers = {}) {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Vary", "Origin");
  if (allowedOrigins.has(origin)) responseHeaders.set("Access-Control-Allow-Origin", origin);
  if (body !== null) responseHeaders.set("Content-Type", "application/json");
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: responseHeaders });
}

function invalid(origin) {
  return response(origin, 400, { ok: false, error: "درخواست نامعتبر است" });
}

function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.name !== "string") return null;
  if (!body.changes || typeof body.changes !== "object" || Array.isArray(body.changes)) return null;
  if (!Array.isArray(body.medals) || body.medals.length > 10) return null;

  const name = utils.normalize(body.name);
  const changes = {};
  for (const [field, value] of Object.entries(body.changes)) {
    if (!Object.hasOwn(EXTRA_FIELDS, field)) return null;
    if (field === "codeforces") {
      if (!Array.isArray(value) || value.length > 10 || value.some((handle) => typeof handle !== "string" || !utils.validHandle(handle))) return null;
      changes[field] = value;
    } else {
      if (typeof value !== "string") return null;
      const normalized = utils.singleLine(value);
      if (normalized.length > 300) return null;
      changes[field] = normalized;
    }
  }

  const medals = [];
  for (const medal of body.medals) {
    if (!Array.isArray(medal) || medal.length !== 3) return null;
    const [year, medalIndex, title] = medal;
    const normalizedYear = utils.englishDigits(year);
    if (!/^\d{4}$/.test(normalizedYear)) return null;
    if (!Number.isInteger(medalIndex) || medalIndex < 0 || medalIndex >= MEDAL_TEXTS.length) return null;
    if (typeof title !== "string") return null;
    const normalizedTitle = utils.singleLine(title);
    if (!normalizedTitle || normalizedTitle.length > 100) return null;
    medals.push([normalizedYear, medalIndex, normalizedTitle]);
  }

  let telegram;
  if (body.telegram !== undefined) {
    if (typeof body.telegram !== "string") return null;
    telegram = utils.singleLine(body.telegram);
    if (telegram.length > 64) return null;
  }
  if (!Object.keys(changes).length && !medals.length) return null;
  return { name, changes, medals, telegram };
}

async function allowSubmission(kv, ip) {
  const key = "rate:" + ip;
  const now = Date.now();
  const raw = await kv.get(key);
  let limit;
  try {
    limit = raw ? JSON.parse(raw) : null;
  } catch {
    limit = null;
  }

  if (!limit || !Number.isInteger(limit.count) || !Number.isFinite(limit.startedAt) || now - limit.startedAt >= HOUR) {
    await kv.put(key, JSON.stringify({ count: 1, startedAt: now }), { expirationTtl: 3600 });
    return true;
  }
  if (limit.count >= MAX_SUBMISSIONS) return false;

  const ttl = Math.min(3600, Math.max(60, Math.ceil((HOUR - (now - limit.startedAt)) / 1000)));
  await kv.put(key, JSON.stringify({ count: limit.count + 1, startedAt: limit.startedAt }), { expirationTtl: ttl });
  return true;
}

export async function handleSubmit(request, bot, kv) {
  const origin = request.headers.get("Origin");
  if (!allowedOrigins.has(origin)) {
    return response(origin, 403, { ok: false, error: "مبدأ مجاز نیست" });
  }
  if (request.method === "OPTIONS") {
    return response(origin, 204, null, {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
  }
  if (request.method !== "POST") return response(origin, 405, { ok: false, error: "روش مجاز نیست" });

  let body;
  try {
    body = await request.json();
  } catch {
    return invalid(origin);
  }
  const submission = validate(body);
  if (!submission) return invalid(origin);
  if (!(await bot.records()).people.has(submission.name)) return invalid(origin);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!(await allowSubmission(kv, ip))) {
    return response(origin, 429, { ok: false, error: "تعداد درخواست‌ها بیش از حد است" });
  }

  const review = editor.reviewText(null, submission.name, submission.changes, submission.medals, {
    site: true,
    telegram: submission.telegram,
  });
  await bot.telegram.sendMessage(bot.adminGroupId, review, { html: true });
  return response(origin, 200, { ok: true });
}
