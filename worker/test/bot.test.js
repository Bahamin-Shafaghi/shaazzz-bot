import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Bot } from "../src/bot.js";
import { FakeKV, files, parseHtml } from "./helpers.js";

const ADMIN_GROUP = -100123, BOT_ID = 999;

// Fake Telegram API: records every call and keeps sent messages so they can be replied to.
function setup(kv = new FakeKV()) {
  const calls = [], messages = new Map(), documents = [];
  let nextId = 100;
  globalThis.fetch = async (url, init) => {
    const method = url.split("/").pop();
    let params;
    if (init.body instanceof FormData) {
      params = Object.fromEntries(init.body.entries());
      documents.push({ name: params.document.name, bytes: new Uint8Array(await params.document.arrayBuffer()), caption: params.caption });
    } else params = JSON.parse(init.body);
    calls.push({ method, ...params });
    let result = true;
    if (method === "getMe") result = { id: BOT_ID, username: "shaazzz_bot" };
    if (method === "sendMessage" || method === "editMessageText") {
      const id = method === "sendMessage" ? nextId++ : params.message_id;
      const parsed = params.parse_mode === "HTML" ? parseHtml(params.text) : { text: params.text, entities: [] };
      result = { message_id: id, chat: { id: params.chat_id, type: params.chat_id < 0 ? "supergroup" : "private" }, from: { id: BOT_ID }, ...parsed, reply_markup: params.reply_markup };
      messages.set(id, result);
    }
    return { json: async () => ({ ok: true, result }) };
  };
  const bot = new Bot({ token: BOT_ID + ":token", adminGroupId: String(ADMIN_GROUP), kv, files: files() });
  let updateId = 1;
  const user = { id: 42, username: "some_user" }, admin = { id: 7, username: "admin" };
  return {
    bot, kv, calls, messages, documents,
    last: () => calls[calls.length - 1],
    text: (text, { chat = { id: 42, type: "private" }, from = user, reply } = {}) => bot.handle({
      update_id: updateId++,
      message: {
        message_id: nextId++, chat, from, text, reply_to_message: reply,
        entities: text.startsWith("/") ? [{ type: "bot_command", offset: 0, length: text.split(" ")[0].length }] : undefined,
      },
    }),
    tap: (messageId, data, from = user) => bot.handle({ update_id: updateId++, callback_query: { id: "q", from, data, message: messages.get(messageId) } }),
    admin, group: { id: ADMIN_GROUP, type: "supergroup" },
  };
}

test("commands, search and year browsing", async () => {
  const t = setup();
  await t.text("/start");
  assert.match(t.last().text, /آرشیو المپیاد کامپیوتر ایران/);
  assert.equal(t.last().reply_parameters, undefined);
  await t.text("/help@other_bot");
  assert.equal(t.last().method, "getMe");
  await t.text("جستجو");
  assert.match(t.last().text, /نام را بعد از/);
  await t.text("جستجو   بهامین شفقی");
  assert.match(t.last().text, /👤 بهامین شفقی/);
  assert.equal(t.last().reply_markup.inline_keyboard[0][0].callback_data, "edit");
  await t.text("جستجو شفقی");
  const suggestions = t.last();
  assert.match(suggestions.text, /منظورتان از «شفقی» کدام فرد است؟/);
  const list = [...t.messages.keys()].pop();
  await t.tap(list, "suggest:0");
  assert.equal(t.last().method, "editMessageText");
  assert.ok(t.last().text.includes("👤 " + suggestions.reply_markup.inline_keyboard[0][0].text));
  await t.text("ملی ۳۵");
  assert.match(t.last().text, /نتایج INOI ملی 1404 \(دورهٔ 35\)/);
  await t.text("جهانی");
  assert.equal(t.last().reply_markup.inline_keyboard[0].length, 4);
  await t.tap([...t.messages.keys()].pop(), "year:ioi:2019");
  assert.match(t.last().text, /نتایج IOI بین‌المللی 2019/);
  await t.text("سلام");
  assert.match(t.last().text, /2019/); // unrelated text is ignored
  await t.text("/approve");
  assert.match(t.last().text, /2019/); // /approve outside the admin group is ignored
  await t.text("/export");
  assert.equal(t.documents.length, 0);
});

test("edit, approve and export", async () => {
  const t = setup();
  await t.text("جستجو بهامین شفقی");
  const profile = [...t.messages.keys()].pop();
  await t.tap(profile, "edit");
  assert.match(t.last().text, /ویرایش اطلاعات «بهامین شفقی»/);
  await t.tap(profile, "edit_submit");
  assert.equal(t.last().show_alert, true);
  await t.tap(profile, "field:note");
  await t.text("یک   یادداشت\nتازه <b>");
  let panel = [...t.messages.keys()].pop();
  assert.ok(t.last().text.includes("📝 یادداشت: یک یادداشت تازه &lt;b&gt; 🆕"));
  await t.tap(panel, "field:codeforces");
  await t.text("bad handle!");
  assert.match(t.last().text, /هندل نامعتبر است/);
  await t.text("tourist, Benq");
  panel = [...t.messages.keys()].pop();
  await t.tap(panel, "field:medal");
  await t.text("۲۰۲۴ ، APIO ، ۱");
  panel = [...t.messages.keys()].pop();
  assert.ok(t.last().text.includes("🎖 مدال جدید: سال 2024 | APIO | 🥈 نقره 🆕"));
  await t.tap(profile, "edit_cancel");
  assert.match(t.last().text, /این پنل ویرایش دیگر فعال نیست/);
  await t.tap(panel, "edit_submit");
  const review = t.calls.filter((call) => call.chat_id === ADMIN_GROUP).pop();
  assert.match(review.text, /^📝 درخواست ویرایش/);
  assert.match(t.last().text, /تغییرات ثبت شد/);
  assert.equal(await t.kv.get("editing:42"), null);
  const reviewMessage = [...t.messages.values()].find((message) => message.chat.id === ADMIN_GROUP);

  // nothing changes before approval
  await t.text("جستجو بهامین شفقی");
  assert.ok(!t.last().text.includes("APIO"));

  await t.text("/approve", { chat: t.group, from: t.admin });
  assert.match(t.last().text, /روی پیام درخواست ویرایش ریپلای کنید/);
  assert.equal(t.last().reply_parameters.message_id > 0, true);
  await t.text("/approve@shaazzz_bot", { chat: t.group, from: t.admin, reply: reviewMessage });
  assert.match(t.last().text, /تأیید شد و اعمال گردید/);
  const marked = t.messages.get(reviewMessage.message_id);
  assert.ok(marked.text.includes("✅ تأیید شد") && !marked.text.includes("/approve"));
  const before = t.calls.length;
  await t.text("/approve", { chat: t.group, from: t.admin, reply: marked });
  assert.equal(t.calls.length, before); // second approval is ignored

  // a new Bot (cold Worker) reads the approved data from KV
  const cold = setup(t.kv);
  await cold.text("جستجو بهامین شفقی");
  const text = cold.last().text;
  assert.ok(text.includes("• سال 2024 | APIO | 🥈 نقره"));
  assert.ok(text.includes("📝 یادداشت: یک یادداشت تازه &lt;b&gt;"));
  assert.ok(text.includes('<a href="https://codeforces.com/profile/tourist">tourist</a> ، <a href="https://codeforces.com/profile/Benq">Benq</a>'));

  // export: one zip with both files and the change list; the list is emptied afterwards
  await cold.text("/export", { chat: t.group, from: t.admin });
  assert.equal(cold.documents.length, 1);
  assert.match(cold.documents[0].caption, /1 تغییر/);
  const dir = mkdtempSync(join(tmpdir(), "export-"));
  writeFileSync(join(dir, "out.zip"), cold.documents[0].bytes);
  execFileSync("python3", ["-c", "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])", join(dir, "out.zip"), dir]);
  const extra = readFileSync(join(dir, "person_extra.csv"), "utf8");
  assert.deepEqual(execFileSync("unzip", ["-Z1", join(dir, "out.zip")]).toString().trim().split("\n").length, 6);
  assert.ok(extra.startsWith("\ufeffname,highschool,university,codeforces,linkedin,note\r\n"));
  assert.match(extra, /بهامین شفقی,[^\r]*,tourist Benq,[^\r]*,یک یادداشت تازه <b>\r\n/);
  assert.match(readFileSync(join(dir, "extra_medals.csv"), "utf8"), /بهامین شفقی,2024,1,APIO\r\n/);
  const changes = readFileSync(join(dir, "changes.txt"), "utf8");
  assert.ok(changes.includes("1. بهامین شفقی") && changes.includes("(@admin)") && changes.includes("سال 2024 | APIO | 🥈 نقره"));
  await cold.text("/export", { chat: t.group, from: t.admin });
  assert.match(cold.documents[1].caption, /تغییری تأیید نشده/);
});
