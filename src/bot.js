import {
  APPROVED_MARK, APPROVE_HINT, CHANGES_FILE, CHANGES_KEY, DATA_KEY, MAX_PENDING_SHOWN, PENDING_KEY, REMOVE_PREFIX, EDITING_PREFIX, EDITING_TTL, EXTRA_FIELDS,
  EXTRA_MEDALS_FILE, FOOTER, INFO_FIELDS, IOI_HISTORY_FILE, IOI_RECORDS_FILE, IOI_WORD, JUDGE_FIELDS, LINK_FIELDS, LIST_FIELDS, MAX_LIST_ITEMS, MAX_TEXT_LENGTH, MAX_TITLE_LENGTH,
  MEDAL_PREFIX, MEDAL_TEXTS, NATIONAL_RECORDS_FILE, NATIONAL_WORD, PERSON_EXTRA_FILE, REJECTED_MARK, REJECT_HINT, RTL, SEARCH_WORD,
  YEARS_PER_ROW,
} from "./consts.js";
import * as editor from "./edit.js";
import { Records } from "./records.js";
import { Telegram, TelegramError, textHtml } from "./telegram.js";
import * as utils from "./utils.js";
import { zip } from "./zip.js";

const escape = utils.escape;
const button = (text, data) => ({ text, callback_data: data });
const markup = (rows) => ({ inline_keyboard: rows });

const editableFingerprints = new WeakMap();
function editableFingerprint(files) {
  if (!editableFingerprints.has(files)) {
    const content = new TextEncoder().encode(files.extra.replace(/^\ufeff/, "") + "\0" + files.medals.replace(/^\ufeff/, ""));
    const digest = globalThis.crypto.subtle.digest("SHA-256", content).then((hash) =>
      Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(""));
    editableFingerprints.set(files, digest);
  }
  return editableFingerprints.get(files);
}

/* ---------- keyboards ---------- */

const homeButton = () => [button("🏠 منوی اصلی", "home")];
const defaultButtons = () => markup([[button("ℹ️ راهنما", "help")]]);
const backButtons = () => markup([homeButton()]);
const cancelButtons = (clearable) => markup([...(clearable ? [[button("🗑 پاک کردن", "edit_clear")]] : []), [button("❌ لغو", "edit_cancel")]]);
const recordButtons = (competition) => markup([[button("‹ بازگشت به سال‌ها", competition)], homeButton()]);
const profileButtons = () => markup([[button("✏️ ویرایش اطلاعات", "edit")], [button("ℹ️ راهنما", "help")]]);

function chunks(items, size) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

function yearsButtons(records, competition) {
  const years = records.getYears(competition).map((year) => button(year, "year:" + competition + ":" + year));
  return markup([...chunks(years, YEARS_PER_ROW), homeButton()]);
}

const GROUPS = { judges: ["💻 حساب‌های جاج", JUDGE_FIELDS], links: ["🔗 لینک‌ها", LINK_FIELDS] };

function editButtons(records, editing) {
  const fields = INFO_FIELDS.map((field) => button(EXTRA_FIELDS[field], "field:" + field));
  for (const group in GROUPS) fields.push(button(GROUPS[group][0], "group:" + group));
  fields.push(button("🎖 مدال جدید", "field:medal"));
  if (records.getExtraMedals(editing.name).length) fields.push(button("🗑 حذف مدال", "medal_remove"));
  return markup([...chunks(fields, 2), [button("❌ لغو", "edit_cancel"), button("✅ ثبت", "edit_submit")]]);
}

function groupButtons(group) {
  const fields = GROUPS[group][1].map((field) => button(EXTRA_FIELDS[field], "field:" + field));
  return markup([...chunks(fields, 2), [button("‹ بازگشت", "edit_back")]]);
}

const isRemoved = (editing, medal) => (editing.removals || []).some((item) => editor.sameMedal(item, medal));

// The person's results in other competitions; tapping one marks it for removal, or unmarks it.
function removeButtons(records, editing) {
  const medals = records.getExtraMedals(editing.name).map((medal, index) =>
    [button((isRemoved(editing, medal) ? "↩️ " : "🗑 ") + editor.medalLine(medal), "unmedal:" + index)]);
  return markup([...medals, [button("‹ بازگشت", "edit_back")]]);
}

/* ---------- texts ---------- */

const code = (text) => "<code>" + escape(text) + "</code>";

function startPanel() {
  return RTL + "<b>🇮🇷 آرشیو المپیاد کامپیوتر ایران</b>" + "\n\n"
    + RTL + "🔎 جست‌وجوی شخص: " + code(SEARCH_WORD + " نام") + "\n"
    + RTL + "🌍 نتایج جهانی: " + code(IOI_WORD + " سال") + "\n"
    + RTL + "🏅 نتایج ملی: " + code(NATIONAL_WORD + " سال") + " یا " + code(NATIONAL_WORD + " دوره") + "\n\n"
    + FOOTER;
}

function helpPanel() {
  return RTL + "<b>ℹ️ راهنما</b>" + "\n\n"
    + RTL + "🔎 جست‌وجوی شخص (با بخشی از نام هم کار می‌کند)" + "\n"
    + RTL + code(SEARCH_WORD + " بهامین شفقی") + "\n\n"
    + RTL + "🌍 نتایج جهانی یک سال (بدون سال: فهرست سال‌ها)" + "\n"
    + RTL + code(IOI_WORD + " 2026") + "\n\n"
    + RTL + "🏅 نتایج ملی یک سال یا یک دوره (بدون عدد: فهرست سال‌ها)" + "\n"
    + RTL + code(NATIONAL_WORD + " 1404") + " یا " + code(NATIONAL_WORD + " 35") + "\n\n"
    + FOOTER;
}

function searchPanel() {
  return RTL + "🔎 نام را بعد از «" + SEARCH_WORD + "» بنویسید:" + "\n"
    + RTL + code(SEARCH_WORD + " بهامین شفقی") + "\n\n"
    + FOOTER;
}

function yearsPanel(competition) {
  return RTL + (competition === "ioi" ? "🌍 سال IOI" : "🏅 سال INOI") + "\n\n" + FOOTER;
}

function yearPanel(records, competition, year) {
  return competition === "ioi" ? records.getIoi(year) : records.getNational(year);
}

function editPanel(records, editing) {
  const current = records.getExtra(editing.name);
  let ret = RTL + "✏️ ویرایش اطلاعات «" + escape(editing.name) + "»" + "\n\n";
  const line = (field) => {
    const changed = field in editing.changes;
    const value = changed ? editing.changes[field] : current[field];
    return RTL + EXTRA_FIELDS[field] + ": " + (utils.fieldHtml(field, value) || "—") + (changed ? " 🆕" : "") + "\n";
  };
  for (const field of INFO_FIELDS) ret += line(field);
  for (const group in GROUPS) {
    const shown = GROUPS[group][1].filter((field) => field in editing.changes || current[field].length);
    ret += "\n" + RTL + "<b>" + GROUPS[group][0] + "</b>" + (shown.length ? "" : ": —") + "\n" + shown.map(line).join("");
  }
  if (editing.medals.length) ret += "\n";
  for (const medal of editing.medals) ret += RTL + MEDAL_PREFIX + escape(editor.medalLine(medal)) + " 🆕" + "\n";
  if (!editing.medals.length && (editing.removals || []).length) ret += "\n";
  for (const medal of editing.removals || []) ret += RTL + REMOVE_PREFIX + escape(editor.medalLine(medal)) + " 🆕" + "\n";
  ret += "\n" + RTL + "برای تغییر هر مورد روی دکمهٔ آن بزنید. تغییرات بعد از «ثبت» و تأیید مدیران اعمال می‌شوند." + "\n";
  return ret + "\n" + FOOTER;
}

function removePanel() {
  return RTL + "🗑 نتیجه‌ای را که باید حذف شود انتخاب کنید. با انتخاب دوباره، حذف آن لغو می‌شود." + "\n"
    + RTL + "نتایج INOI و IOI قابل حذف نیستند.";
}

function waitingPanel(field) {
  if (field === "medal") {
    return RTL + "🎖 مدال جدید را در یک پیام به این شکل بفرستید:" + "\n"
      + RTL + "سال ، عنوان ، شمارهٔ مدال ، رتبه (اختیاری)" + "\n"
      + RTL + "مثال: 2024 ، APIO ، 1" + "\n"
      + RTL + "مثال با رتبه: 2024 ، ICPC World Finals ، 4 ، 25" + "\n\n"
      + MEDAL_TEXTS.map((text, index) => RTL + index + " = " + text + "\n").join("");
  }
  if (field === "codeforces") {
    return RTL + "✍️ هندل‌های کدفورسز را به ترتیب در یک پیام بفرستید (با فاصله، کاما یا خط جدید جدا کنید)." + "\n"
      + RTL + "این لیست جایگزین لیست قبلی می‌شود." + "\n"
      + RTL + "مثال: tourist Benq";
  }
  if (Object.hasOwn(LIST_FIELDS, field)) {
    return RTL + "✍️ «" + EXTRA_FIELDS[field] + "» را در یک پیام بفرستید (چند مورد را با فاصله، کاما یا خط جدید جدا کنید)." + "\n"
      + RTL + "این لیست جایگزین لیست قبلی می‌شود." + "\n"
      + RTL + (LIST_FIELDS[field] ? "مثال: " + LIST_FIELDS[field] + "username یا فقط username" : "مثال: https://example.com");
  }
  return RTL + "✍️ مقدار جدید «" + EXTRA_FIELDS[field] + "» را بفرستید.";
}

// '2024 ، APIO ، 1' -> ['2024', 1, 'APIO'], with an optional rank at the end (same order as extra_medals rows) or null
export function parseMedal(text) {
  const parts = text.replaceAll("،", ",").split(",").map(utils.singleLine);
  if (parts.length < 3 || parts.length > 4 || !/^[0-9]{4}$/.test(parts[0]) || !parts[1] || parts[1].length > MAX_TITLE_LENGTH || !utils.isDigits(parts[2])) return null;
  if (parts.length === 4 && !/^[1-9][0-9]{0,3}$/.test(parts[3])) return null;
  const index = parseInt(parts[2], 10);
  if (index >= MEDAL_TEXTS.length) return null;
  return [parts[0], index, parts[1], ...parts.slice(3)];
}

// 'جستجو علی رضا' -> ['جستجو', 'علی رضا']; 'ملی' -> ['ملی', '']
function splitCommand(text) {
  text = utils.normalize(text);
  const space = text.indexOf(" ");
  return space === -1 ? [text, ""] : [text.slice(0, space), utils.normalize(text.slice(space + 1))];
}

function changesText(changes) {
  let ret = "تغییرات تأییدشده از آخرین خروجی: " + changes.length + "\n";
  changes.forEach((change, index) => {
    ret += "\n" + (index + 1) + ". " + change.name + "\n";
    ret += "   زمان تأیید (UTC): " + change.time + "\n";
    ret += "   تأییدکننده: " + change.admin.id + (change.admin.username ? " (@" + change.admin.username + ")" : "") + "\n";
    for (const field in change.changes) {
      const value = change.changes[field];
      ret += "   " + EXTRA_FIELDS[field] + ": " + utils.fieldText(field, value) + "\n";
    }
    for (const medal of change.medals) ret += "   " + MEDAL_PREFIX + editor.medalLine(medal) + "\n";
    for (const medal of change.removals || []) ret += "   " + REMOVE_PREFIX + editor.medalLine(medal) + "\n";
  });
  return ret;
}

/* ---------- bot ---------- */

let cache = null; // { raw, files, base, records } survives between requests while the Worker instance stays warm

export class Bot {
  // files: bundled CSV texts { national, ioi, history, medals, extra }; kv: Workers KV namespace
  constructor({ token, adminGroupId, kv, files, api }) {
    this.telegram = new Telegram(token, api);
    this.adminGroupId = parseInt(adminGroupId || "0", 10);
    this.kv = kv;
    this.files = files;
  }

  /* ----- storage ----- */

  // The two editable files live in KV until the versions in the site repository change.
  async records() {
    const raw = await this.kv.get(DATA_KEY);
    const base = await editableFingerprint(this.files);
    if (cache && cache.raw === raw && cache.files === this.files && cache.base === base) return cache.records;
    if (!raw) {
      cache = { raw, files: this.files, base, records: new Records(this.files) };
      return cache.records;
    }

    const editable = JSON.parse(raw);
    if (!editable.base || editable.base === base) {
      cache = { raw, files: this.files, base, records: new Records(this.files, editable) };
      return cache.records;
    }

    const records = new Records(this.files, this.files);
    const changes = await this.getChanges();
    for (const change of changes) editor.applyRequest(records, change.name, change.changes, change.medals, change.removals);
    if (changes.length) {
      await this.saveRecords(records);
    } else {
      await this.kv.delete(DATA_KEY);
      cache = { raw: null, files: this.files, base, records };
    }
    return cache.records;
  }

  async saveRecords(records) {
    const base = await editableFingerprint(this.files);
    const editable = editor.editableFiles(records);
    const raw = JSON.stringify({ base, ...editable });
    await this.kv.put(DATA_KEY, raw);
    cache = { raw, files: this.files, base, records: new Records(this.files, editable) };
  }

  async getEditing(userId) {
    const raw = await this.kv.get(EDITING_PREFIX + userId);
    return raw ? JSON.parse(raw) : null;
  }

  setEditing(userId, editing) {
    return this.kv.put(EDITING_PREFIX + userId, JSON.stringify(editing), { expirationTtl: EDITING_TTL });
  }

  // Review messages in the admin group that are neither approved nor rejected yet: [{ id, name, time, site }]
  async getPending() {
    const raw = await this.kv.get(PENDING_KEY);
    return raw ? JSON.parse(raw) : [];
  }

  async sendReview(review, name, site) {
    const sent = await this.telegram.sendMessage(this.adminGroupId, review, { html: true });
    const pending = await this.getPending();
    pending.push({ id: sent.message_id, name, time: new Date().toISOString(), site });
    await this.kv.put(PENDING_KEY, JSON.stringify(pending));
  }

  async closePending(messageId) {
    const pending = await this.getPending();
    const left = pending.filter((item) => item.id !== messageId);
    if (left.length !== pending.length) await this.kv.put(PENDING_KEY, JSON.stringify(left));
  }

  deleteEditing(userId) {
    return this.kv.delete(EDITING_PREFIX + userId);
  }

  async getChanges() {
    return JSON.parse(await this.kv.get(CHANGES_KEY) || "[]");
  }

  /* ----- sending helpers ----- */

  // Like Message.reply_text: quotes the message outside private chats and stays in its forum topic.
  replyOptions(message) {
    return {
      replyTo: message.chat.type !== "private" ? message.message_id : undefined,
      threadId: message.is_topic_message ? message.message_thread_id : undefined,
    };
  }

  send(message, text, keyboard, html) {
    return this.telegram.sendMessage(message.chat.id, text, { keyboard, html, ...this.replyOptions(message) });
  }

  async edit(query, text, keyboard, html) {
    try {
      await this.telegram.editMessageText(query.message.chat.id, query.message.message_id, text, { keyboard, html });
    } catch (error) {
      if (!(error instanceof TelegramError && error.badRequest && error.description.includes("message is not modified"))) throw error;
    }
  }

  /* ----- dispatch ----- */

  async handle(update) {
    if (update.callback_query) return this.onButton(update.callback_query);
    const message = update.message;
    if (!message) return;
    if (await this.onEditInput(message)) return;
    const command = await this.command(message);
    if (command === "approve" && message.chat.id === this.adminGroupId) return this.approve(message);
    if (command === "disapprove" && message.chat.id === this.adminGroupId) return this.disapprove(message);
    if (command === "pending" && message.chat.id === this.adminGroupId) return this.pending(message);
    if (command === "export" && message.chat.id === this.adminGroupId) return this.exportChanges(message);
    if (command === "start") return this.send(message, startPanel(), defaultButtons(), true);
    if (command === "help") return this.send(message, helpPanel(), defaultButtons(), true);
    if (message.text && command === null) return this.onText(message);
  }

  // Name of the bot command the message starts with, "" for a command meant for another bot, null if none.
  async command(message) {
    const entity = (message.entities || [])[0];
    if (!message.text || !entity || entity.type !== "bot_command" || entity.offset !== 0) return null;
    const [name, target] = message.text.slice(1, entity.length).split("@");
    if (target !== undefined && target.toLowerCase() !== (await this.telegram.getUsername()).toLowerCase()) return "";
    return name.toLowerCase();
  }

  /* ----- person search ----- */

  async personResult(message, name) {
    const records = await this.records();
    name = utils.normalize(name);
    if (records.search.hasPerson(name)) {
      name = records.search.getExact(name)[0];
      return this.send(message, records.getProfile(name), profileButtons(), true);
    }
    const suggestions = records.search.getMatching(name);
    if (!suggestions.length) {
      return this.send(message, RTL + "برای «" + name + "» رکوردی پیدا نشد." + "\n\n" + FOOTER, defaultButtons());
    }
    const keyboard = markup([...suggestions.map((person, index) => [button(person, "suggest:" + index)]), homeButton()]);
    return this.send(message, RTL + "منظورتان از «" + name + "» کدام فرد است؟" + "\n\n" + FOOTER, keyboard);
  }

  async onText(message) {
    const [word, argument] = splitCommand(message.text);
    if (word === SEARCH_WORD) {
      if (!argument) return this.send(message, searchPanel(), defaultButtons(), true);
      return this.personResult(message, argument);
    }
    if (word === IOI_WORD || word === NATIONAL_WORD) {
      const competition = word === IOI_WORD ? "ioi" : "national";
      const records = await this.records();
      if (!argument) return this.send(message, yearsPanel(competition), yearsButtons(records, competition));
      return this.send(message, yearPanel(records, competition, argument), recordButtons(competition));
    }
  }

  /* ----- editing ----- */

  // Remove the buttons of the current panel; optionally replace its text too.
  async disablePanel(editing, text) {
    try {
      if (text === undefined) {
        await this.telegram.call("editMessageReplyMarkup", { chat_id: editing.chat_id, message_id: editing.message_id });
      } else {
        await this.telegram.editMessageText(editing.chat_id, editing.message_id, text);
      }
    } catch (error) {
      if (!(error instanceof TelegramError && error.badRequest)) throw error;
    }
  }

  // If this user is waiting to type a field value, consume the message. Returns true when consumed.
  async onEditInput(message) {
    if (!message.from) return false;
    const editing = await this.getEditing(message.from.id);
    if (!editing || !editing.waiting || message.chat.id !== editing.chat_id) return false;
    if (!message.text) {
      await this.send(message, RTL + "لطفاً مقدار را به صورت متن بفرستید.");
      return true;
    }
    if (editing.waiting === "medal") {
      const medal = parseMedal(message.text);
      if (medal === null) {
        await this.send(message, RTL + "فرمت درست نیست. مثل این بفرستید: 2024 ، APIO ، 1");
        return true;
      }
      editing.medals.push(medal);
    } else if (Object.hasOwn(LIST_FIELDS, editing.waiting)) {
      const items = utils.parseList(editing.waiting, message.text);
      if (!items || !items.length || items.length > MAX_LIST_ITEMS) {
        await this.send(message, RTL + (LIST_FIELDS[editing.waiting]
          ? (editing.waiting === "codeforces" ? "هندل" : "نام کاربری") + " نامعتبر است. فقط حروف انگلیسی، عدد و _ . - مجاز است. دوباره بفرستید."
          : "نشانی نامعتبر است. نشانی کامل را با https:// بفرستید."));
        return true;
      }
      editing.changes[editing.waiting] = items;
    } else {
      const value = utils.singleLine(message.text);
      if (value.length > MAX_TEXT_LENGTH) {
        await this.send(message, RTL + "متن خیلی طولانی است. حداکثر " + MAX_TEXT_LENGTH + " نویسه بفرستید.");
        return true;
      }
      editing.changes[editing.waiting] = value;
    }
    editing.waiting = null;
    await this.disablePanel(editing, RTL + "✅ ارسال شد.");
    const panel = await this.telegram.sendMessage(editing.chat_id, editPanel(await this.records(), editing), { keyboard: editButtons(await this.records(), editing), html: true });
    editing.message_id = panel.message_id;
    await this.setEditing(message.from.id, editing);
    return true;
  }

  async submitEdit(query, editing) {
    const removals = editing.removals || [];
    if (!Object.keys(editing.changes).length && !editing.medals.length && !removals.length) {
      await this.telegram.call("answerCallbackQuery", { callback_query_id: query.id, text: "هنوز تغییری نداده‌اید.", show_alert: true });
      return;
    }
    if (!this.adminGroupId) {
      return this.edit(query, RTL + "امکان ویرایش فعلاً فعال نیست." + "\n\n" + FOOTER, defaultButtons());
    }
    await this.sendReview(editor.reviewText(query.from, editing.name, editing.changes, editing.medals, { removals }), editing.name, false);
    await this.deleteEditing(query.from.id);
    return this.edit(query, RTL + "✅ تغییرات ثبت شد. پس از تأیید مدیران اعمال می‌شود." + "\n\n" + FOOTER, defaultButtons());
  }

  // The review message a command replies to, closed with the given mark so it cannot be decided twice.
  // Returns the parsed request, or null when the command should do nothing more.
  async decide(message, mark) {
    const replied = message.reply_to_message;
    if (!replied || !replied.from || replied.from.id !== this.telegram.id) {
      await this.send(message, RTL + "روی پیام درخواست ویرایش ریپلای کنید.");
      return null;
    }
    const parsed = editor.parseReview(replied.text);
    if (parsed === null) {
      await this.send(message, RTL + "این پیام درخواست ویرایش معتبری نیست.");
      return null;
    }
    if (replied.text.includes(mark)) return null;
    if (replied.text.includes(APPROVED_MARK)) {
      await this.send(message, RTL + "این درخواست قبلاً تأیید شده است.");
      return null;
    }
    if (replied.text.includes(REJECTED_MARK)) {
      await this.send(message, RTL + "این درخواست قبلاً رد شده است.");
      return null;
    }
    const marked = textHtml(replied.text, replied.entities || [], 0, escape)
      .replaceAll("\n" + RTL + REJECT_HINT, "").replaceAll(APPROVE_HINT, mark);
    try {
      await this.telegram.editMessageText(replied.chat.id, replied.message_id, marked, { html: true });
    } catch (error) {
      if (error instanceof TelegramError && error.badRequest) return null;
      throw error;
    }
    await this.closePending(replied.message_id);
    return parsed;
  }

  // /disapprove as a reply to a review message in the admin group: closes the request without applying it.
  async disapprove(message) {
    if (await this.decide(message, REJECTED_MARK)) return this.send(message, RTL + "❌ درخواست رد شد.");
  }

  // /approve as a reply to a review message in the admin group. The changes are read back from the
  // replied message itself, which is then marked as approved so a second /approve is ignored.
  async approve(message) {
    const parsed = await this.decide(message, APPROVED_MARK);
    if (!parsed) return;
    const [name, changes, medals, removals] = parsed;
    const records = await this.records();
    editor.applyRequest(records, name, changes, medals, removals);
    await this.saveRecords(records);
    const log = await this.getChanges();
    log.push({ time: new Date().toISOString(), name, changes, medals, removals, admin: { id: message.from.id, username: message.from.username } });
    await this.kv.put(CHANGES_KEY, JSON.stringify(log));
    return this.send(message, RTL + "✅ تأیید شد و اعمال گردید.");
  }

  // /pending in the admin group: links to the review messages that are still undecided.
  async pending(message) {
    const pending = await this.getPending();
    if (!pending.length) return this.send(message, RTL + "✅ درخواست تعیین‌وضعیت‌نشده‌ای وجود ندارد.");
    // messages of a supergroup (-100...) have links; a basic group's do not
    const group = String(this.adminGroupId);
    const link = (item) => group.startsWith("-100")
      ? '<a href="https://t.me/c/' + group.slice(4) + "/" + item.id + '">' + escape(item.name) + "</a>" : escape(item.name);
    let ret = RTL + "<b>📋 درخواست‌های تعیین‌وضعیت‌نشده: " + pending.length + "</b>" + "\n\n";
    pending.slice(0, MAX_PENDING_SHOWN).forEach((item, index) => {
      ret += RTL + (index + 1) + ". " + link(item) + " — " + (item.site ? "سایت" : "بات") + " — " + item.time.slice(0, 10) + "\n";
    });
    if (pending.length > MAX_PENDING_SHOWN) ret += "\n" + RTL + "و " + (pending.length - MAX_PENDING_SHOWN) + " درخواست دیگر";
    return this.send(message, ret, undefined, true);
  }

  // /export in the admin group: a zip with the five data files and the approvals since the last export.
  async exportChanges(message) {
    const files = editor.editableFiles(await this.records());
    const changes = await this.getChanges();
    const now = new Date();
    const archive = zip([
      [NATIONAL_RECORDS_FILE, this.files.national],
      [IOI_RECORDS_FILE, this.files.ioi],
      [IOI_HISTORY_FILE, this.files.history],
      [PERSON_EXTRA_FILE, files.extra],
      [EXTRA_MEDALS_FILE, files.medals],
      [CHANGES_FILE, changesText(changes)],
    ], now);
    const name = "shaazzz-data-" + now.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-") + ".zip";
    const caption = changes.length
      ? RTL + "📦 " + changes.length + " تغییر تأییدشده از آخرین خروجی"
      : RTL + "📦 از آخرین خروجی تغییری تأیید نشده است.";
    await this.telegram.sendDocument(message.chat.id, name, archive, { caption, ...this.replyOptions(message) });
    if (changes.length) await this.kv.put(CHANGES_KEY, "[]");
  }

  /* ----- buttons ----- */

  async editPanel(query, editing) {
    const records = await this.records();
    return this.edit(query, editPanel(records, editing), editButtons(records, editing), true);
  }

  async onButton(query) {
    try {
      await this.telegram.call("answerCallbackQuery", { callback_query_id: query.id });
    } catch (error) {
      if (!(error instanceof TelegramError && error.badRequest
        && (error.description.includes("too old") || error.description.includes("query id is invalid")))) throw error;
    }
    const data = query.data || "";
    if (!query.message) return;

    if (data === "home") return this.edit(query, startPanel(), defaultButtons(), true);
    if (data === "help") return this.edit(query, helpPanel(), backButtons(), true);
    if (data === "ioi" || data === "national") {
      return this.edit(query, yearsPanel(data), yearsButtons(await this.records(), data));
    }
    if (data.startsWith("year:")) {
      const [, competition, ...year] = data.split(":");
      return this.edit(query, yearPanel(await this.records(), competition, year.join(":")), recordButtons(competition));
    }
    if (data.startsWith("suggest:")) {
      const records = await this.records();
      // name of the tapped suggestion = the text of button #i in the message's own keyboard
      const row = ((query.message.reply_markup || {}).inline_keyboard || [])[parseInt(data.slice(8), 10)];
      const name = row && row[0] ? row[0].text : null;
      if (!name || !records.search.hasPerson(name)) {
        return this.edit(query, RTL + "این پیشنهاد دیگر در دسترس نیست. دوباره نام را جست‌وجو کنید." + "\n\n" + FOOTER, defaultButtons());
      }
      return this.edit(query, records.getProfile(name), profileButtons(), true);
    }
    if (data === "edit") {
      const records = await this.records();
      // name shown in a profile message = the text after '👤 ' on its own line
      const line = (query.message.text || "").split("\n").map((text) => text.replaceAll(RTL, "").trim()).find((text) => text.startsWith("👤 "));
      const name = line ? line.slice(3) : null;
      if (!name || !records.search.hasPerson(name)) {
        return this.edit(query, RTL + "این دکمه دیگر معتبر نیست. دوباره نام را جست‌وجو کنید." + "\n\n" + FOOTER, defaultButtons());
      }
      const old = await this.getEditing(query.from.id);
      if (old) await this.disablePanel(old);
      const editing = { name, changes: {}, medals: [], waiting: null, chat_id: query.message.chat.id, message_id: query.message.message_id };
      await this.setEditing(query.from.id, editing);
      return this.edit(query, editPanel(records, editing), editButtons(records, editing), true);
    }
    if (data.startsWith("field:") || data.startsWith("group:") || data.startsWith("unmedal:") || data === "medal_remove" || data === "edit_back" || data === "edit_clear" || data === "edit_cancel" || data === "edit_submit") {
      const editing = await this.getEditing(query.from.id);
      if (!editing || editing.message_id !== query.message.message_id) {
        return this.edit(query, RTL + "این پنل ویرایش دیگر فعال نیست." + "\n\n" + FOOTER, defaultButtons());
      }
      if (data === "edit_cancel") {
        await this.deleteEditing(query.from.id);
        return this.edit(query, RTL + "❌ ویرایش لغو شد." + "\n\n" + FOOTER, defaultButtons());
      }
      if (data === "edit_submit") return this.submitEdit(query, editing);
      if (data === "edit_clear") {
        if (!Object.hasOwn(EXTRA_FIELDS, editing.waiting || "")) return;
        editing.changes[editing.waiting] = Object.hasOwn(LIST_FIELDS, editing.waiting) ? [] : "";
        editing.waiting = null;
        await this.setEditing(query.from.id, editing);
        return this.editPanel(query, editing);
      }
      if (data === "edit_back") return this.editPanel(query, editing);
      if (data === "medal_remove") return this.edit(query, removePanel(), removeButtons(await this.records(), editing));
      if (data.startsWith("unmedal:")) {
        const medal = (await this.records()).getExtraMedals(editing.name)[parseInt(data.slice(8), 10)];
        if (!medal) return this.editPanel(query, editing);
        const removals = editing.removals || [];
        editing.removals = isRemoved(editing, medal) ? removals.filter((item) => !editor.sameMedal(item, medal)) : [...removals, medal];
        await this.setEditing(query.from.id, editing);
        return this.editPanel(query, editing);
      }
      if (data.startsWith("group:")) {
        if (!Object.hasOwn(GROUPS, data.slice(6))) return;
        return this.edit(query, editPanel(await this.records(), editing), groupButtons(data.slice(6)), true);
      }
      if (data !== "field:medal" && !Object.hasOwn(EXTRA_FIELDS, data.slice(6))) return;
      editing.waiting = data.slice(6);
      await this.setEditing(query.from.id, editing);
      return this.edit(query, waitingPanel(editing.waiting), cancelButtons(editing.waiting !== "medal"));
    }
  }
}
