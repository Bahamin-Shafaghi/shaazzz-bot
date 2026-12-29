import { COUNTRY_CODES, HANDLE_SEPARATOR, LIST_FIELDS, MEDALS, NAMED_LINK_FIELDS, NATIONAL_FIRST_YEAR, CATEGORIES } from "./consts.js";

const LETTERS = { "ئ": "ی", "ي": "ی", "ى": "ی", "ك": "ک", "أ": "ا", "إ": "ا", "آ": "ا", "ؤ": "و", "ة": "ه" };
const DROPPED = /[\u0621\u064b-\u0652\u0670\u200c-\u200f ]/g;
const HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };

export function escape(text) {
  return String(text).replace(/[&<>"']/g, (c) => HTML[c]);
}

// urllib.parse.quote with the default safe="/"
export function quote(text) {
  return encodeURIComponent(text)
    .replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%2F/g, "/");
}

// A field value as HTML: list fields become links, the others plain text.
// name: on a profile, the person's name, shown as the text of links whose handle is an opaque id (Quera)
export function fieldHtml(field, value, name) {
  if (!Object.hasOwn(LIST_FIELDS, field)) return escape(value);
  const base = LIST_FIELDS[field];
  const text = (item, index) => name && NAMED_LINK_FIELDS.includes(field) ? name + (index ? " (" + (index + 1) + ")" : "") : item;
  return value.map((item, index) => base ? '<a href="' + base + quote(item) + '">' + escape(text(item, index)) + "</a>" : escape(item)).join(HANDLE_SEPARATOR);
}

// A field value as plain text.
export function fieldText(field, value) {
  return Object.hasOwn(LIST_FIELDS, field) ? value.join(" ") : value;
}

export function englishDigits(text) {
  return String(text).replace(/[۰-۹٠-٩]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

export function normalize(text) {
  return englishDigits(text).replace(/^ +| +$/g, "");
}

export function words(text) {
  return String(text).split(/\s+/).filter(Boolean);
}

export function singleLine(text) {
  return words(englishDigits(text)).join(" ");
}

export function searchKey(text) {
  return normalize(text).toLowerCase().replace(/[ئيىكأإآؤة]/g, (c) => LETTERS[c]).replace(DROPPED, "");
}

export function splitHandles(text) {
  return [...new Set(normalize(text).split(/[\s,،]+/).filter(Boolean))];
}

export function validHandle(handle) {
  return /^[A-Za-z0-9_.\-]+$/.test(handle);
}

export function validUrl(url) {
  return /^https?:\/\/[^\s,،<>"']+$/i.test(url) && url.length <= 200;
}

// The items of a list field typed by a user (full profile addresses are reduced to the account name), or null if any is invalid.
export function parseList(field, text) {
  const base = LIST_FIELDS[field];
  const items = splitHandles(text).map((item) => {
    if (!base) return item;
    const address = item.replace(/^https?:\/\/(www\.)?/i, "");
    const prefix = base.replace(/^https?:\/\/(www\.)?/i, "");
    if (address.toLowerCase().startsWith(prefix.toLowerCase())) item = address.slice(prefix.length).replace(/\/+$/, "");
    return item.replace(/^@/, "");
  });
  return validList(field, items) ? [...new Set(items)] : null;
}

export function validList(field, items) {
  return items.every((item) => typeof item === "string" && (LIST_FIELDS[field] ? validHandle(item) : validUrl(item)));
}

export function isDigits(text) {
  return /^[0-9]+$/.test(text);
}

export function nationalYear(number) {
  number = normalize(number);
  if (isDigits(number) && parseInt(number, 10) < 1000) return String(NATIONAL_FIRST_YEAR + parseInt(number, 10));
  return number;
}

export function medalToIndex(medal) {
  const index = CATEGORIES.indexOf(medal);
  return index === -1 ? null : index;
}

export function getIoiName(name) {
  const chars = Array.from(normalize(name));
  if (MEDALS.includes(chars[0])) chars.shift();
  return normalize(chars.join(""));
}

export function getIoiMedal(name) {
  const index = MEDALS.indexOf(Array.from(normalize(name))[0]);
  return index === -1 ? MEDALS.length : index;
}

export function getFlag(country) {
  const code = COUNTRY_CODES[normalize(country)];
  if (!code) return "🌍";
  return String.fromCodePoint(0x1f1e6 + code.charCodeAt(0) - 65, 0x1f1e6 + code.charCodeAt(1) - 65);
}

export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  text = text.replace(/^\ufeff/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.length > 1 || r[0]).map((r) => {
    const record = {};
    head.forEach((name, index) => { record[name] = r[index] || ""; });
    return record;
  });
}

// csv.writer defaults: QUOTE_MINIMAL, "\r\n" line ends; the file starts with a BOM (utf-8-sig)
export function writeCsv(rows) {
  return "\ufeff" + rows.map((row) => row.map((value) => {
    value = String(value);
    return /[",\r\n]/.test(value) ? '"' + value.replace(/"/g, '""') + '"' : value;
  }).join(",") + "\r\n").join("");
}
