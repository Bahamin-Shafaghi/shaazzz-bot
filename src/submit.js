import { EXTRA_FIELDS, LIST_FIELDS, MAX_LIST_ITEMS, MAX_TEXT_LENGTH, MAX_TITLE_LENGTH, MEDAL_TEXTS } from "./consts.js";
import { allowedOrigins, response } from "./cors.js";
import * as editor from "./edit.js";
import * as utils from "./utils.js";

const HOUR = 60 * 60 * 1000;
const MAX_SUBMISSIONS = 5;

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
    if (Object.hasOwn(LIST_FIELDS, field)) {
      if (!Array.isArray(value) || value.length > MAX_LIST_ITEMS || !utils.validList(field, value)) return null;
      changes[field] = [...new Set(value)];
    } else {
      if (typeof value !== "string") return null;
      const normalized = utils.singleLine(value);
      if (normalized.length > MAX_TEXT_LENGTH) return null;
      changes[field] = normalized;
    }
  }

  const medals = [];
  for (const medal of body.medals) {
    if (!Array.isArray(medal) || medal.length < 3 || medal.length > 4) return null;
    const [year, medalIndex, title] = medal;
    const rank = medal.length === 4 ? utils.englishDigits(medal[3]) : "";
    if (rank && !/^[1-9][0-9]{0,3}$/.test(rank)) return null;
    const normalizedYear = utils.englishDigits(year);
    if (!/^\d{4}$/.test(normalizedYear)) return null;
    if (!Number.isInteger(medalIndex) || medalIndex < 0 || medalIndex >= MEDAL_TEXTS.length) return null;
    if (typeof title !== "string") return null;
    const normalizedTitle = utils.singleLine(title);
    if (!normalizedTitle || normalizedTitle.length > MAX_TITLE_LENGTH) return null;
    medals.push([normalizedYear, medalIndex, normalizedTitle, ...(rank ? [rank] : [])]);
  }

  // results to delete: [year, medal index, title, rank?], as shown on the profile
  const removals = [];
  if (body.removals !== undefined) {
    if (!Array.isArray(body.removals) || body.removals.length > 20) return null;
    for (const medal of body.removals) {
      if (!Array.isArray(medal) || medal.length < 3 || medal.length > 4) return null;
      if (typeof medal[0] !== "string" || !Number.isInteger(medal[1]) || typeof medal[2] !== "string") return null;
      if (medal.length === 4 && typeof medal[3] !== "string") return null;
      removals.push(medal);
    }
  }

  let telegram;
  if (body.telegram !== undefined) {
    if (typeof body.telegram !== "string") return null;
    telegram = utils.singleLine(body.telegram);
    if (telegram.length > 64) return null;
  }
  return { name, changes, medals, removals, telegram };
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
  const records = await bot.records();
  if (!records.people.has(submission.name)) return invalid(origin);
  // only results the person really has, in the bot's own form
  const existing = records.getExtraMedals(submission.name);
  submission.removals = existing.filter((medal) => submission.removals.some((item) => editor.sameMedal(item, medal)));
  if (!Object.keys(submission.changes).length && !submission.medals.length && !submission.removals.length) return invalid(origin);

  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (!(await allowSubmission(kv, ip))) {
    return response(origin, 429, { ok: false, error: "تعداد درخواست‌ها بیش از حد است" });
  }

  const review = editor.reviewText(null, submission.name, submission.changes, submission.medals, {
    site: true,
    telegram: submission.telegram,
    removals: submission.removals,
  });
  await bot.sendReview(review, submission.name, true);
  return response(origin, 200, { ok: true });
}
