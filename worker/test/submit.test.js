import assert from "node:assert/strict";
import test from "node:test";
import { Bot } from "../src/bot.js";
import { parseReview } from "../src/edit.js";
import { handleSubmit } from "../src/submit.js";
import { FakeKV, files, parseHtml } from "./helpers.js";

const ADMIN_GROUP = -100123, BOT_ID = 999;
const ORIGIN = "https://shaazzz.ir";
const person = "بهامین شفقی";

function setup() {
  const kv = new FakeKV(), calls = [], messages = [];
  let nextId = 100;
  globalThis.fetch = async (url, init) => {
    const method = url.split("/").pop();
    const params = JSON.parse(init.body);
    calls.push({ method, ...params });
    let result = true;
    if (method === "sendMessage") {
      const parsed = params.parse_mode === "HTML" ? parseHtml(params.text) : { text: params.text, entities: [] };
      result = {
        message_id: nextId++,
        chat: { id: params.chat_id, type: params.chat_id < 0 ? "supergroup" : "private" },
        from: { id: BOT_ID, username: "shaazzz_bot" },
        ...parsed,
        reply_markup: params.reply_markup,
      };
      messages.push(result);
    }
    return { json: async () => ({ ok: true, result }) };
  };
  const bot = new Bot({ token: BOT_ID + ":token", adminGroupId: String(ADMIN_GROUP), kv, files: files() });
  return { bot, kv, calls, messages };
}

function makeRequest(body, { method = "POST", origin = ORIGIN, ip = "203.0.113.1" } = {}) {
  const headers = new Headers();
  if (origin !== null) headers.set("Origin", origin);
  if (ip !== null) headers.set("CF-Connecting-IP", ip);
  if (method === "POST" && body !== undefined) headers.set("Content-Type", "application/json");
  const init = { method, headers };
  if (body !== undefined && method !== "GET" && method !== "HEAD") {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  return new Request("https://worker.test/submit", init);
}

test("site submissions create approvable admin reviews", async () => {
  const state = setup();
  const response = await handleSubmit(makeRequest({
    name: person,
    changes: { highschool: "Site High School" },
    medals: [["۲۰۲۵", 1, "APIO"]],
    telegram: "@site_user\nsecond line",
  }), state.bot, state.kv);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(response.headers.get("Vary"), "Origin");
  const adminMessages = state.calls.filter((call) => call.method === "sendMessage" && call.chat_id === ADMIN_GROUP);
  assert.equal(adminMessages.length, 1);
  assert.match(state.messages[0].text, /🆔 کاربر: سایت — تلگرام: @site_user second line/);
  assert.deepEqual(parseReview(state.messages[0].text), [
    person,
    { highschool: "Site High School" },
    [["2025", 1, "APIO"]],
  ]);

  await state.bot.handle({
    update_id: 1,
    message: {
      message_id: 200,
      chat: { id: ADMIN_GROUP, type: "supergroup" },
      from: { id: 7, username: "admin" },
      text: "/approve",
      entities: [{ type: "bot_command", offset: 0, length: 8 }],
      reply_to_message: state.messages[0],
    },
  });
  const profile = (await state.bot.records()).getProfile(person);
  assert.match(profile, /دبیرستان: Site High School/);
  assert.match(profile, /سال 2025 \| APIO \| 🥈 نقره/);
});

test("CORS preflight, bad origins, and methods", async () => {
  const state = setup();
  const preflight = await handleSubmit(makeRequest(undefined, { method: "OPTIONS" }), state.bot, state.kv);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(preflight.headers.get("Vary"), "Origin");
  assert.equal(preflight.headers.get("Access-Control-Allow-Methods"), "POST, OPTIONS");
  assert.equal(preflight.headers.get("Access-Control-Allow-Headers"), "Content-Type");

  const denied = await handleSubmit(makeRequest({}, { origin: "https://malicious.example" }), state.bot, state.kv);
  assert.equal(denied.status, 403);
  const missingOrigin = await handleSubmit(makeRequest({}, { origin: null }), state.bot, state.kv);
  assert.equal(missingOrigin.status, 403);
  const get = await handleSubmit(makeRequest(undefined, { method: "GET" }), state.bot, state.kv);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(state.calls.filter((call) => call.method === "sendMessage").length, 0);
});

test("invalid submissions return 400 without sending or consuming a rate slot", async () => {
  const valid = { name: person, changes: { highschool: "Valid" }, medals: [] };
  const cases = [
    ["unknown name", { ...valid, name: "Unknown Person" }],
    ["unknown field", { ...valid, changes: { unknown: "value" } }],
    ["invalid handle", { ...valid, changes: { codeforces: ["not a handle"] } }],
    ["bad medal year", { ...valid, medals: [["25", 0, "APIO"]] }],
    ["out-of-range medal index", { ...valid, medals: [["2025", 5, "APIO"]] }],
    ["empty submission", { name: person, changes: {}, medals: [] }],
    ["invalid JSON", "{not json"],
  ];
  for (const [name, body] of cases) {
    const state = setup();
    const response = await handleSubmit(makeRequest(body), state.bot, state.kv);
    assert.equal(response.status, 400, name);
    assert.deepEqual(await response.json(), { ok: false, error: "درخواست نامعتبر است" }, name);
    assert.equal(state.calls.filter((call) => call.method === "sendMessage").length, 0, name);
    assert.equal(state.kv.store.has("rate:203.0.113.1"), false, name);
  }
});

test("rate limit allows five accepted submissions per IP per hour", async () => {
  const state = setup();
  const body = { name: person, changes: { highschool: "Rate limited" }, medals: [] };
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await handleSubmit(makeRequest(body), state.bot, state.kv);
    assert.equal(response.status, 200);
  }
  const limited = await handleSubmit(makeRequest(body), state.bot, state.kv);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  const otherIp = await handleSubmit(makeRequest(body, { ip: "203.0.113.2" }), state.bot, state.kv);
  assert.equal(otherIp.status, 200);
  assert.equal(state.calls.filter((call) => call.method === "sendMessage").length, 6);
});
