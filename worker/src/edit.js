import {
  APPROVE_HINT, EXTRA_FIELDS, MEDAL_PREFIX, MEDAL_TEXTS, NAME_PREFIX, REVIEW_TITLE, RTL, USER_PREFIX,
} from "./consts.js";
import * as utils from "./utils.js";

export function medalLine(medal) {
  return "سال " + medal[0] + " | " + medal[2] + " | " + MEDAL_TEXTS[medal[1]];
}

export function reviewText(user, name, changes, medals, { site = false, telegram } = {}) {
  let ret = REVIEW_TITLE + "\n\n";
  ret += RTL + NAME_PREFIX + utils.escape(name) + "\n";
  const userLine = site
    ? "سایت" + (telegram ? " — تلگرام: " + utils.escape(telegram) : "")
    : user.id + (user.username ? " (@" + utils.escape(user.username) + ")" : "");
  ret += RTL + USER_PREFIX + userLine + "\n\n";
  for (const field in changes) {
    const rendered = field === "codeforces" ? utils.codeforcesLinks(changes[field]) : utils.escape(changes[field]);
    ret += RTL + EXTRA_FIELDS[field] + ": " + rendered + "\n";
  }
  for (const medal of medals) ret += RTL + MEDAL_PREFIX + utils.escape(medalLine(medal)) + "\n";
  return ret + "\n" + RTL + APPROVE_HINT;
}

// Inverse of reviewText, run on the plain text of the review message.
export function parseReview(text) {
  if (!text || !text.startsWith(REVIEW_TITLE)) return null;
  let name = null;
  const changes = {}, medals = [];
  for (let line of text.split("\n")) {
    line = line.replaceAll(RTL, "").trim();
    if (line.startsWith(NAME_PREFIX) && name === null) {
      name = line.slice(NAME_PREFIX.length);
    } else if (line.startsWith(MEDAL_PREFIX)) {
      const body = line.slice(MEDAL_PREFIX.length);
      const first = body.indexOf(" | "), last = body.lastIndexOf(" | ");
      if (first === -1 || last === first) throw new Error("bad medal line: " + line);
      const index = MEDAL_TEXTS.indexOf(body.slice(last + 3));
      if (index === -1) throw new Error("bad medal text: " + line);
      medals.push([body.slice(0, first).replaceAll("سال ", ""), index, body.slice(first + 3, last)]);
    } else {
      for (const field in EXTRA_FIELDS) {
        const prefix = EXTRA_FIELDS[field] + ":";
        if (line.startsWith(prefix)) {
          const value = line.slice(prefix.length).trim();
          changes[field] = field === "codeforces" ? utils.splitHandles(value) : value;
        }
      }
    }
  }
  if (name === null) return null;
  return [name, changes, medals];
}

function person(records, name) {
  if (!records.people.has(name)) records.people.set(name, { national: [], ioi: [], extra_medals: [] });
  return records.people.get(name);
}

export function applyChanges(records, name, changes) {
  Object.assign(person(records, name), changes);
}

export function addMedal(records, name, year, medalIndex, title) {
  person(records, name).extra_medals.push([String(year), parseInt(medalIndex, 10), title]);
}

// The two editable files, rebuilt from records exactly as the Python bot writes them.
export function editableFiles(records) {
  const fields = Object.keys(EXTRA_FIELDS);
  const extra = [["name", ...fields]], medals = [["name", "year", "medal_index", "title"]];
  for (const [name, data] of records.people) {
    const values = fields.map((field) => field === "codeforces" ? (data.codeforces || []).join(" ") : data[field] || "");
    if (values.some(Boolean)) extra.push([name, ...values]);
    for (const medal of data.extra_medals) medals.push([name, ...medal]);
  }
  return { extra: utils.writeCsv(extra), medals: utils.writeCsv(medals) };
}
