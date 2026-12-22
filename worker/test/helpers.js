import { readFileSync } from "node:fs";

const data = new URL("../../data/", import.meta.url);
const read = (name) => readFileSync(new URL(name, data), "utf8");

export const files = () => ({
  national: read("national_records.csv"), ioi: read("ioi_records.csv"), history: read("ioi_history.csv"),
  medals: read("extra_medals.csv"), extra: read("person_extra.csv"),
});

export class FakeKV {
  constructor() { this.store = new Map(); this.reads = 0; this.writes = 0; }
  async get(key) { this.reads++; return this.store.has(key) ? this.store.get(key) : null; }
  async put(key, value) { this.writes++; this.store.set(key, value); }
  async delete(key) { this.writes++; this.store.delete(key); }
}

// HTML as Telegram would store it: plain text + entities (only the tags the bot uses).
export function parseHtml(html) {
  const entities = [], open = [];
  let text = "";
  const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
  for (const part of html.split(/(<[^>]+>)/)) {
    const tag = /^<(\/?)(\w+)(?: href="([^"]*)")?>$/.exec(part);
    if (!tag) { text += unescape(part); continue; }
    if (!tag[1]) { open.push({ tag: tag[2], offset: text.length, url: tag[3] }); continue; }
    const start = open.pop();
    const type = { a: "text_link", b: "bold", code: "code" }[start.tag];
    if (text.length > start.offset) entities.push({ type, offset: start.offset, length: text.length - start.offset, ...(start.url ? { url: unescape(start.url) } : {}) });
  }
  return { text, entities };
}
