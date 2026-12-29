import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Bot } from "../src/bot.js";
import { CHANGES_KEY, DATA_KEY } from "../src/consts.js";
import { FakeKV, files, parseHtml } from "./helpers.js";

const ADMIN_GROUP = -100123, BOT_ID = 999;

// Fake Telegram API: records every call and keeps sent messages so they can be replied to.
function setup(kv = new FakeKV(), bundledFiles = files()) {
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
  const bot = new Bot({ token: BOT_ID + ":token", adminGroupId: String(ADMIN_GROUP), kv, files: bundledFiles });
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

async function approve(t, name, changes, medals = []) {
  await t.text("جستجو " + name);
  let panel = [...t.messages.keys()].pop();
  await t.tap(panel, "edit");
  for (const [field, value] of Object.entries(changes)) {
    await t.tap(panel, "field:" + field);
    await t.text(value);
    panel = [...t.messages.keys()].pop();
  }
  for (const medal of medals) {
    await t.tap(panel, "field:medal");
    await t.text(medal);
    panel = [...t.messages.keys()].pop();
  }
  await t.tap(panel, "edit_submit");
  const review = [...t.messages.values()].filter((message) => message.chat.id === ADMIN_GROUP).at(-1);
  await t.text("/approve", { chat: t.group, from: t.admin, reply: review });
}

function extractZip(bytes) {
  const dir = mkdtempSync(join(tmpdir(), "export-"));
  const archive = join(dir, "out.zip");
  writeFileSync(archive, bytes);
  execFileSync("python3", ["-c", "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])", archive, dir]);
  return dir;
}

function fingerprint(files) {
  return createHash("sha256").update(files.extra.replace(/^\ufeff/, "") + "\0" + files.medals.replace(/^\ufeff/, "")).digest("hex");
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
  await t.tap(panel, "field:medal");
  await t.text("2023 ، ICPC World Finals ، 4 ، ۲۵");
  panel = [...t.messages.keys()].pop();
  assert.ok(t.last().text.includes("سال 2023 | ICPC World Finals | 🎖 شرکت‌کننده | رتبه 25 🆕") || /ICPC World Finals \| [^|]+ \| رتبه 25 🆕/.test(t.last().text));
  await t.tap(panel, "group:judges");
  assert.ok(JSON.stringify(t.last().reply_markup).includes("field:atcoder"));
  await t.tap(panel, "edit_back");
  await t.tap(panel, "field:atcoder");
  await t.text("https://atcoder.jp/users/bahamin, other_one");
  panel = [...t.messages.keys()].pop();
  assert.ok(t.last().text.includes('<a href="https://atcoder.jp/users/bahamin">bahamin</a> ، <a href="https://atcoder.jp/users/other_one">other_one</a> 🆕'));
  await t.tap(panel, "field:github");
  await t.text("@Bahamin-Shafaghi");
  panel = [...t.messages.keys()].pop();
  await t.tap(panel, "field:website");
  await t.text("not a url");
  assert.match(t.last().text, /نشانی نامعتبر است/);
  await t.text("https://example.com/me https://blog.example.com");
  panel = [...t.messages.keys()].pop();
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
  assert.match(text, /• سال 2023 \| ICPC World Finals \| [^\n|]+ 25\n/);
  assert.ok(text.includes('<a href="https://atcoder.jp/users/other_one">other_one</a>'));
  assert.ok(text.includes('<a href="https://github.com/Bahamin-Shafaghi">Bahamin-Shafaghi</a>'));
  assert.ok(text.includes("🌐 وب‌سایت: https://example.com/me ، https://blog.example.com"));
  assert.ok(text.includes('<a href="https://codeforces.com/profile/tourist">tourist</a> ، <a href="https://codeforces.com/profile/Benq">Benq</a>'));

  // export: one zip with both files and the change list; the list is emptied afterwards
  await cold.text("/export", { chat: t.group, from: t.admin });
  assert.equal(cold.documents.length, 1);
  assert.match(cold.documents[0].caption, /1 تغییر/);
  const dir = extractZip(cold.documents[0].bytes);
  const extra = readFileSync(join(dir, "person_extra.csv"), "utf8");
  assert.deepEqual(execFileSync("unzip", ["-Z1", join(dir, "out.zip")]).toString().trim().split("\n").length, 6);
  assert.ok(extra.startsWith("\ufeffname,highschool,university,codeforces,linkedin,note,atcoder,quera,leetcode,codechef,github,website,telegram,blog\r\n"));
  assert.match(extra, /بهامین شفقی,[^\r]*,tourist Benq,[^\r]*,یک یادداشت تازه <b>,bahamin other_one,,,,Bahamin-Shafaghi,https:\/\/example.com\/me https:\/\/blog.example.com,,\r\n/);
  const medalsFile = readFileSync(join(dir, "extra_medals.csv"), "utf8");
  assert.match(medalsFile, /بهامین شفقی,2024,1,APIO,\r\n/);
  assert.match(medalsFile, /بهامین شفقی,2023,4,ICPC World Finals,25\r\n/);
  const changes = readFileSync(join(dir, "changes.txt"), "utf8");
  assert.ok(changes.includes("1. بهامین شفقی") && changes.includes("(@admin)") && changes.includes("سال 2024 | APIO | 🥈 نقره"));
  await cold.text("/export", { chat: t.group, from: t.admin });
  assert.match(cold.documents[1].caption, /تغییری تأیید نشده/);
});

test("repo data replaces the KV copy", async () => {
  const kv = new FakeKV();
  const initialFiles = files();
  const initial = setup(kv, initialFiles);

  await approve(initial, "بهامین شفقی", { highschool: "Approval A High School" });
  await initial.text("/export", { chat: initial.group, from: initial.admin });
  const firstExport = extractZip(initial.documents[0].bytes);
  const filesWithA = {
    ...initialFiles,
    extra: readFileSync(join(firstExport, "person_extra.csv"), "utf8"),
    medals: readFileSync(join(firstExport, "extra_medals.csv"), "utf8"),
  };

  await approve(initial, "حمید شفیع زاده", { university: "Approval B University" }, ["2025, APIO, 0"]);
  const changesBeforeRedeploy = JSON.parse(await kv.get(CHANGES_KEY));
  assert.equal(changesBeforeRedeploy.length, 1);
  assert.equal(changesBeforeRedeploy[0].name, "حمید شفیع زاده");
  assert.deepEqual(changesBeforeRedeploy[0].changes, { university: "Approval B University" });
  assert.deepEqual(changesBeforeRedeploy[0].medals, [["2025", 0, "APIO"]]);

  const redeployed = setup(kv, filesWithA);
  await redeployed.text("جستجو بهامین شفقی");
  assert.match(redeployed.last().text, /دبیرستان: Approval A High School/);
  await redeployed.text("جستجو حمید شفیع زاده");
  assert.match(redeployed.last().text, /دانشگاه: Approval B University/);
  assert.match(redeployed.last().text, /سال 2025 \| APIO \| 🥇 طلا/);
  const rebasedRaw = await kv.get(DATA_KEY);
  assert.equal(JSON.parse(rebasedRaw).base, fingerprint(filesWithA));
  const changesAfterRedeploy = JSON.parse(await kv.get(CHANGES_KEY));
  assert.equal(changesAfterRedeploy.length, 1);
  assert.equal(changesAfterRedeploy[0].name, "حمید شفیع زاده");

  const sameBundle = setup(kv, { ...filesWithA });
  await sameBundle.text("جستجو بهامین شفقی");
  assert.equal(await kv.get(DATA_KEY), rebasedRaw);

  await sameBundle.text("/export", { chat: sameBundle.group, from: sameBundle.admin });
  assert.deepEqual(JSON.parse(await kv.get(CHANGES_KEY)), []);
  const secondExport = extractZip(sameBundle.documents[0].bytes);
  const filesWithAB = {
    ...initialFiles,
    extra: readFileSync(join(secondExport, "person_extra.csv"), "utf8"),
    medals: readFileSync(join(secondExport, "extra_medals.csv"), "utf8"),
  };
  const redeployedAgain = setup(kv, filesWithAB);
  await redeployedAgain.text("جستجو بهامین شفقی");
  assert.equal(await kv.get(DATA_KEY), null);
  assert.match(redeployedAgain.last().text, /دبیرستان: Approval A High School/);
  await redeployedAgain.text("جستجو حمید شفیع زاده");
  assert.match(redeployedAgain.last().text, /دانشگاه: Approval B University/);
  assert.match(redeployedAgain.last().text, /سال 2025 \| APIO \| 🥇 طلا/);

  const legacyFiles = files();
  const legacyKv = new FakeKV();
  const legacyRaw = JSON.stringify({
    extra: "\ufeffname,highschool,university,codeforces,linkedin,note\r\nبهامین شفقی,Legacy High School,,,,\r\n",
    medals: legacyFiles.medals,
  });
  await legacyKv.put(DATA_KEY, legacyRaw);
  const legacy = setup(legacyKv, legacyFiles);
  await legacy.text("جستجو بهامین شفقی");
  assert.match(legacy.last().text, /دبیرستان: Legacy High School/);
  assert.equal(await legacyKv.get(DATA_KEY), legacyRaw);
});

test("clearing a field from the bot", async () => {
  const t = await setup();
  await approve(t, "بهامین شفقی", { github: "octocat", note: "یادداشت" });
  await t.text("جستجو بهامین شفقی");
  assert.ok(t.last().text.includes("octocat"));

  let panel = [...t.messages.keys()].pop();
  await t.tap(panel, "edit");
  await t.tap(panel, "field:medal");
  assert.ok(!JSON.stringify(t.last().reply_markup).includes("edit_clear"));
  await t.tap(panel, "edit_clear");
  await t.tap(panel, "edit_cancel");

  await t.text("جستجو بهامین شفقی");
  panel = [...t.messages.keys()].pop();
  await t.tap(panel, "edit");
  for (const field of ["github", "note"]) {
    await t.tap(panel, "field:" + field);
    assert.ok(JSON.stringify(t.last().reply_markup).includes("edit_clear"));
    await t.tap(panel, "edit_clear");
    assert.ok(t.last().text.includes(": — 🆕"));
  }
  await t.tap(panel, "edit_submit");
  const review = [...t.messages.values()].filter((message) => message.chat.id === ADMIN_GROUP).at(-1);
  await t.text("/approve", { chat: t.group, from: t.admin, reply: review });
  assert.match(t.last().text, /تأیید شد و اعمال گردید/);
  await t.text("جستجو بهامین شفقی");
  assert.ok(!t.last().text.includes("octocat"));
  assert.ok(!t.last().text.includes("یادداشت"));
});

test("disapproving a request", async () => {
  const t = await setup();
  await t.text("جستجو بهامین شفقی");
  const panel = [...t.messages.keys()].pop();
  await t.tap(panel, "edit");
  await t.tap(panel, "field:university");
  await t.text("Rejected University");
  await t.tap([...t.messages.keys()].pop(), "edit_submit");
  const review = [...t.messages.values()].filter((message) => message.chat.id === ADMIN_GROUP).at(-1);
  assert.ok(review.text.includes("/approve") && review.text.includes("/disapprove"));
  assert.match(review.text, /رشته و دانشگاه: Rejected University/);

  await t.text("/disapprove", { chat: t.group, from: t.user, reply: review });
  await t.text("/disapprove", { chat: t.group, from: t.admin });
  assert.match(t.last().text, /ریپلای کنید/);
  await t.text("/disapprove@shaazzz_bot", { chat: t.group, from: t.admin, reply: review });
  assert.match(t.last().text, /درخواست رد شد/);
  const marked = t.messages.get(review.message_id);
  assert.ok(marked.text.includes("❌ رد شد") && !marked.text.includes("/approve") && !marked.text.includes("/disapprove"));

  await t.text("/approve", { chat: t.group, from: t.admin, reply: marked });
  assert.match(t.last().text, /قبلاً رد شده/);
  await t.text("جستجو بهامین شفقی");
  assert.ok(!t.last().text.includes("Rejected University"));
  assert.equal(await t.kv.get(CHANGES_KEY), null);

  // an approved request cannot be rejected afterwards
  await approve(t, "بهامین شفقی", { quera: "pcg4wx" });
  const approved = [...t.messages.values()].filter((message) => message.chat.id === ADMIN_GROUP && message.text.includes("✅ تأیید شد") && message.text.includes("pcg4wx")).at(-1);
  await t.text("/disapprove", { chat: t.group, from: t.admin, reply: approved });
  assert.match(t.last().text, /قبلاً تأیید شده/);
  await t.text("جستجو بهامین شفقی");
  assert.ok(t.last().text.includes('<a href="https://quera.org/profile/pcg4wx">بهامین شفقی</a>'));

  // a review message sent before the label changed is still approved
  const old = review.text.replace("رشته و دانشگاه", "دانشگاه").replace("❌ رد شد", "برای تأیید، به این پیام پاسخ دهید: /approve").replace("Rejected", "Old Label");
  const oldReview = { ...review, message_id: 9000, text: old, entities: [] };
  t.messages.set(9000, oldReview);
  await t.text("/approve", { chat: t.group, from: t.admin, reply: oldReview });
  await t.text("جستجو بهامین شفقی");
  assert.match(t.last().text, /رشته و دانشگاه: Old Label University/);
});

test("removing a result of another competition and listing pending requests", async () => {
  const t = await setup();
  const reviews = () => [...t.messages.values()].filter((message) => message.chat.id === ADMIN_GROUP && message.text.startsWith("📝"));
  const search = async () => { await t.text("جستجو بهامین شفقی"); return [...t.messages.keys()].pop(); };

  await t.text("/pending");
  assert.equal(t.calls.filter((call) => call.method === "sendMessage").length, 0); // only in the admin group
  await t.text("/pending", { chat: t.group, from: t.admin });
  assert.match(t.last().text, /وجود ندارد/);

  let panel = await search();
  await t.tap(panel, "edit");
  assert.ok(!JSON.stringify(t.last().reply_markup).includes("medal_remove")); // nothing to remove yet
  await t.tap(panel, "edit_cancel");
  await approve(t, "بهامین شفقی", {}, ["2024, APIO, 1, 7", "2023, ICPC Regional, 0"]);
  await t.text("/pending", { chat: t.group, from: t.admin });
  assert.match(t.last().text, /وجود ندارد/);

  panel = await search();
  assert.ok(t.last().text.includes("APIO") && t.last().text.includes("ICPC Regional"));
  await t.tap(panel, "edit");
  await t.tap(panel, "medal_remove");
  assert.ok(t.last().text.includes("INOI و IOI"));
  await t.tap(panel, "unmedal:0");
  assert.ok(t.last().text.includes("🗑 حذف مدال: سال 2024 | APIO | 🥈 نقره | رتبه 7 🆕") || t.last().text.includes("🗑 حذف مدال: سال 2024 | APIO"));
  await t.tap(panel, "unmedal:0"); // tapping again takes it back
  assert.ok(!t.last().text.includes("🗑 حذف مدال"));
  await t.tap(panel, "edit_submit");
  assert.equal(reviews().length, 1); // nothing to submit
  await t.tap(panel, "unmedal:0");
  await t.tap(panel, "edit_submit");
  const first = reviews().at(-1);
  assert.ok(first.text.includes("🗑 حذف مدال: سال 2024 | APIO"));

  // a second request, rejected later
  panel = await search();
  await t.tap(panel, "edit");
  await t.tap(panel, "unmedal:1");
  await t.tap(panel, "edit_submit");
  const second = reviews().at(-1);

  await t.text("/pending@shaazzz_bot", { chat: t.group, from: t.admin });
  assert.ok(t.last().text.includes(": 2</b>"));
  assert.ok(t.last().text.includes('<a href="https://t.me/c/123/' + first.message_id + '">بهامین شفقی</a>'));
  assert.ok(t.last().text.includes('<a href="https://t.me/c/123/' + second.message_id + '">بهامین شفقی</a>'));

  await t.text("/approve", { chat: t.group, from: t.admin, reply: first });
  await t.text("/pending", { chat: t.group, from: t.admin });
  assert.ok(t.last().text.includes(": 1</b>") && !t.last().text.includes("/" + first.message_id + '"'));
  await t.text("/disapprove", { chat: t.group, from: t.admin, reply: second });
  await t.text("/pending", { chat: t.group, from: t.admin });
  assert.match(t.last().text, /وجود ندارد/);

  await search();
  assert.ok(!t.last().text.includes("APIO") && t.last().text.includes("ICPC Regional"));
  assert.ok(t.last().text.includes("INOI")); // national results are untouched

  // the removal survives new site data and is written to the export
  const log = JSON.parse(await t.kv.get(CHANGES_KEY));
  assert.deepEqual(log.at(-1).removals, [["2024", 1, "APIO", "7"]]);
  await t.text("/export", { chat: t.group, from: t.admin });
  const dir = extractZip(t.documents.at(-1).bytes);
  const medals = readFileSync(join(dir, "extra_medals.csv"), "utf8");
  assert.ok(!medals.includes("APIO,7") && medals.includes("ICPC Regional"));
  assert.ok(readFileSync(join(dir, "changes.txt"), "utf8").includes("🗑 حذف مدال: سال 2024 | APIO"));
});
