import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Bot } from "../src/bot.js";
import { handleData } from "../src/data.js";
import { handleSubmit } from "../src/submit.js";
import { FakeKV, files, parseHtml } from "./helpers.js";

const ADMIN_GROUP = -100123, BOT_ID = 999;
const ORIGIN = "https://shaazzz.ir";

function setup() {
  const kv = new FakeKV(), bundled = files(), messages = [], documents = [];
  let nextMessageId = 100;
  globalThis.fetch = async (url, init) => {
    const method = url.split("/").pop();
    let result = true;
    if (init.body instanceof FormData) {
      const form = Object.fromEntries(init.body.entries());
      if (method === "sendDocument") {
        documents.push({ name: form.document.name, bytes: new Uint8Array(await form.document.arrayBuffer()) });
      }
    } else {
      const params = JSON.parse(init.body);
      if (method === "sendMessage") {
        result = {
          message_id: nextMessageId++,
          chat: { id: params.chat_id, type: params.chat_id < 0 ? "supergroup" : "private" },
          from: { id: BOT_ID, username: "shaazzz_bot" },
          ...parseHtml(params.text),
          reply_markup: params.reply_markup,
        };
        messages.push(result);
      }
    }
    return { json: async () => ({ ok: true, result }) };
  };
  const bot = new Bot({ token: BOT_ID + ":token", adminGroupId: String(ADMIN_GROUP), kv, files: bundled });
  return { bot, kv, bundled, messages, documents };
}

function dataRequest({ method = "GET", origin } = {}) {
  return new Request("https://worker.test/data", {
    method,
    headers: origin ? { Origin: origin } : {},
  });
}

function extractExtra(bytes) {
  const dir = mkdtempSync(join(tmpdir(), "data-export-"));
  const archive = join(dir, "export.zip");
  writeFileSync(archive, bytes);
  execFileSync("python3", [
    "-c",
    "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])",
    archive,
    dir,
  ]);
  return readFileSync(join(dir, "person_extra.csv"), "utf8");
}

test("GET /data returns bundled CSVs when there are no approvals", async () => {
  const state = setup();
  const response = await handleData(dataRequest(), state.bot, state.bundled);
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "application/json");
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=60");
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal(data.national, state.bundled.national);
  assert.equal(data.ioi, state.bundled.ioi);
  assert.equal(data.history, state.bundled.history);
  assert.equal(data.extra, state.bundled.extra);
  assert.equal(data.medals, state.bundled.medals);
});

test("GET /data reflects approved site edits and matches /export", async () => {
  const state = setup();
  const submitResponse = await handleSubmit(new Request("https://worker.test/submit", {
    method: "POST",
    headers: { Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "بهامین شفقی",
      changes: { highschool: "Data Endpoint High School" },
      medals: [],
    }),
  }), state.bot, state.kv);
  assert.equal(submitResponse.status, 200);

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

  const response = await handleData(dataRequest({ origin: ORIGIN }), state.bot, state.bundled);
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.extra.includes("بهامین شفقی,Data Endpoint High School,"), true);

  await state.bot.handle({
    update_id: 2,
    message: {
      message_id: 201,
      chat: { id: ADMIN_GROUP, type: "supergroup" },
      from: { id: 7, username: "admin" },
      text: "/export",
      entities: [{ type: "bot_command", offset: 0, length: 7 }],
    },
  });
  assert.equal(data.extra, extractExtra(state.documents[0].bytes));
});

test("GET /data enforces CORS and supports preflight", async () => {
  const state = setup();
  const allowed = await handleData(dataRequest({ origin: ORIGIN }), state.bot, state.bundled);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(allowed.headers.get("Vary"), "Origin");

  const denied = await handleData(dataRequest({ origin: "https://malicious.example" }), state.bot, state.bundled);
  assert.equal(denied.status, 403);

  const preflight = await handleData(dataRequest({ method: "OPTIONS", origin: ORIGIN }), state.bot, state.bundled);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(preflight.headers.get("Vary"), "Origin");
  assert.equal(preflight.headers.get("Access-Control-Allow-Methods"), "GET, OPTIONS");
  assert.equal(preflight.headers.get("Access-Control-Allow-Headers"), "Content-Type");
});
