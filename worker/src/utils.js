import { CODEFORCES_URL, COUNTRY_CODES, HANDLE_SEPARATOR, MEDALS, NATIONAL_FIRST_YEAR, CATEGORIES } from "./consts.js";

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

export function codeforcesLink(handle) {
  return '<a href="' + CODEFORCES_URL + quote(handle) + '">' + escape(handle) + "</a>";
}

export function codeforcesLinks(handles) {
  return handles.map(codeforcesLink).join(HANDLE_SEPARATOR);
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
