export class TelegramError extends Error {
  constructor(method, body) {
    super(method + ": " + body.description);
    this.code = body.error_code;
    this.description = body.description || "";
  }

  get badRequest() {
    return this.code === 400;
  }
}

export class Telegram {
  constructor(token, api = "https://api.telegram.org") {
    this.url = api + "/bot" + token + "/";
    this.id = parseInt(token.split(":")[0], 10);
    this.username = null;
  }

  async call(method, params, form) {
    const response = await fetch(this.url + method, form
      ? { method: "POST", body: form }
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params || {}) });
    const body = await response.json();
    if (!body.ok) throw new TelegramError(method, body);
    return body.result;
  }

  async getUsername() {
    if (!this.username) this.username = (await this.call("getMe")).username;
    return this.username;
  }

  sendMessage(chatId, text, { keyboard, html, replyTo, threadId } = {}) {
    return this.call("sendMessage", {
      chat_id: chatId, text,
      parse_mode: html ? "HTML" : undefined,
      reply_markup: keyboard || undefined,
      reply_parameters: replyTo ? { message_id: replyTo } : undefined,
      message_thread_id: threadId || undefined,
      link_preview_options: { is_disabled: true },
    });
  }

  editMessageText(chatId, messageId, text, { keyboard, html } = {}) {
    return this.call("editMessageText", {
      chat_id: chatId, message_id: messageId, text,
      parse_mode: html ? "HTML" : undefined,
      reply_markup: keyboard || undefined,
      link_preview_options: { is_disabled: true },
    });
  }

  sendDocument(chatId, name, bytes, { caption, replyTo, threadId } = {}) {
    const form = new FormData();
    form.set("chat_id", String(chatId));
    if (caption) form.set("caption", caption);
    if (replyTo) form.set("reply_parameters", JSON.stringify({ message_id: replyTo }));
    if (threadId) form.set("message_thread_id", String(threadId));
    form.set("document", new Blob([bytes], { type: "application/zip" }), name);
    return this.call("sendDocument", null, form);
  }
}

// Message.text_html of python-telegram-bot: the message text with its entities as HTML.
export function textHtml(text, entities, offset = 0, escape) {
  const sorted = [...entities].sort((a, b) => a.offset - b.offset);
  const parsed = new Set();
  let html = "", last = 0;
  for (const entity of sorted) {
    if (parsed.has(entity)) continue;
    const nested = sorted.filter((other) => other !== entity && other.offset >= entity.offset
      && other.offset + other.length <= entity.offset + entity.length);
    nested.forEach((other) => parsed.add(other));
    const part = text.substr(entity.offset - offset, entity.length);
    const inner = nested.length ? textHtml(part, nested, entity.offset, escape) : escape(part);
    let insert = inner;
    if (entity.type === "text_link") insert = '<a href="' + entity.url + '">' + inner + "</a>";
    else if (entity.type === "text_mention" && entity.user) insert = '<a href="tg://user?id=' + entity.user.id + '">' + inner + "</a>";
    else if (entity.type === "blockquote") insert = "<blockquote>" + inner + "</blockquote>";
    else if (entity.type === "expandable_blockquote") insert = "<blockquote expandable>" + inner + "</blockquote>";
    else if (entity.type === "bold") insert = "<b>" + inner + "</b>";
    else if (entity.type === "italic") insert = "<i>" + inner + "</i>";
    else if (entity.type === "code") insert = "<code>" + inner + "</code>";
    else if (entity.type === "pre") insert = entity.language ? '<pre><code class="' + entity.language + '">' + inner + "</code></pre>" : "<pre>" + inner + "</pre>";
    else if (entity.type === "underline") insert = "<u>" + inner + "</u>";
    else if (entity.type === "strikethrough") insert = "<s>" + inner + "</s>";
    else if (entity.type === "spoiler") insert = '<span class="tg-spoiler">' + inner + "</span>";
    else if (entity.type === "custom_emoji") insert = '<tg-emoji emoji-id="' + entity.custom_emoji_id + '">' + inner + "</tg-emoji>";
    html += escape(text.slice(last, entity.offset - offset)) + insert;
    last = entity.offset - offset + entity.length;
  }
  return html + escape(text.slice(last));
}
