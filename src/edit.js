import {
  APPROVE_HINT, EXTRA_FIELDS, LIST_FIELDS, MEDAL_PREFIX, MEDAL_TEXTS, NAME_PREFIX, OLD_LABELS, RANK_PREFIX, REJECT_HINT, REMOVE_PREFIX, REVIEW_TITLE, RTL, USER_PREFIX,
} from "./consts.js";
import * as utils from "./utils.js";

export function medalLine(medal) {
  return "سال " + medal[0] + " | " + medal[2] + " | " + MEDAL_TEXTS[medal[1]] + (medal[3] ? " | " + RANK_PREFIX + medal[3] : "");
}

// "سال 2024 | APIO | نقره | رتبه 3" -> ['2024', 1, 'APIO', '3']
function parseMedalLine(body) {
  const rank = /^(.*) \| رتبه ([0-9]+)$/.exec(body);
  if (rank) body = rank[1];
  const first = body.indexOf(" | "), last = body.lastIndexOf(" | ");
  if (first === -1 || last === first) throw new Error("bad medal line: " + body);
  const index = MEDAL_TEXTS.indexOf(body.slice(last + 3));
  if (index === -1) throw new Error("bad medal text: " + body);
  return [body.slice(0, first).replaceAll("سال ", ""), index, body.slice(first + 3, last), ...(rank ? [rank[2]] : [])];
}

const medalKey = (medal) => JSON.stringify([String(medal[0]), Number(medal[1]), medal[2], String(medal[3] || "")]);

export const sameMedal = (first, second) => medalKey(first) === medalKey(second);

// removals: results of other competitions to delete (INOI and IOI results cannot be removed)
export function reviewText(user, name, changes, medals, { site = false, telegram, removals = [] } = {}) {
  let ret = REVIEW_TITLE + "\n\n";
  ret += RTL + NAME_PREFIX + utils.escape(name) + "\n";
  const userLine = site
    ? "سایت" + (telegram ? " — تلگرام: " + utils.escape(telegram) : "")
    : user.id + (user.username ? " (@" + utils.escape(user.username) + ")" : "");
  ret += RTL + USER_PREFIX + userLine + "\n\n";
  for (const field in changes) {
    ret += RTL + EXTRA_FIELDS[field] + ": " + utils.fieldHtml(field, changes[field]) + "\n";
  }
  for (const medal of medals) ret += RTL + MEDAL_PREFIX + utils.escape(medalLine(medal)) + "\n";
  for (const medal of removals) ret += RTL + REMOVE_PREFIX + utils.escape(medalLine(medal)) + "\n";
  return ret + "\n" + RTL + APPROVE_HINT + "\n" + RTL + REJECT_HINT;
}

// Inverse of reviewText, run on the plain text of the review message.
export function parseReview(text) {
  if (!text || !text.startsWith(REVIEW_TITLE)) return null;
  let name = null;
  const changes = {}, medals = [], removals = [];
  for (let line of text.split("\n")) {
    line = line.replaceAll(RTL, "").trim();
    if (line.startsWith(NAME_PREFIX) && name === null) {
      name = line.slice(NAME_PREFIX.length);
    } else if (line.startsWith(MEDAL_PREFIX)) {
      medals.push(parseMedalLine(line.slice(MEDAL_PREFIX.length)));
    } else if (line.startsWith(REMOVE_PREFIX)) {
      removals.push(parseMedalLine(line.slice(REMOVE_PREFIX.length)));
    } else {
      const labels = [...Object.entries(EXTRA_FIELDS).map(([field, label]) => [label, field]), ...Object.entries(OLD_LABELS)];
      for (const [label, field] of labels) {
        const prefix = label + ":";
        if (line.startsWith(prefix)) {
          const value = line.slice(prefix.length).trim();
          changes[field] = Object.hasOwn(LIST_FIELDS, field) ? utils.splitHandles(value) : value;
        }
      }
    }
  }
  if (name === null) return null;
  return [name, changes, medals, removals];
}

function person(records, name) {
  if (!records.people.has(name)) records.people.set(name, { national: [], ioi: [], extra_medals: [] });
  return records.people.get(name);
}

export function applyChanges(records, name, changes) {
  Object.assign(person(records, name), changes);
}

export function addMedal(records, name, year, medalIndex, title, rank) {
  person(records, name).extra_medals.push([String(year), parseInt(medalIndex, 10), title, ...(rank ? [String(rank)] : [])]);
}

// Deletes one matching result of another competition; false when the person has no such result.
export function removeMedal(records, name, medal) {
  const medals = person(records, name).extra_medals;
  const index = medals.findIndex((item) => sameMedal(item, medal));
  if (index === -1) return false;
  medals.splice(index, 1);
  return true;
}

// One approved request: field changes, then removed results, then new ones.
export function applyRequest(records, name, changes, medals, removals = []) {
  if (Object.keys(changes).length) applyChanges(records, name, changes);
  for (const medal of removals) removeMedal(records, name, medal);
  for (const medal of medals) addMedal(records, name, ...medal);
}

// The two editable files, rebuilt from records exactly as the Python bot writes them.
export function editableFiles(records) {
  const fields = Object.keys(EXTRA_FIELDS);
  const extra = [["name", ...fields]], medals = [["name", "year", "medal_index", "title", "rank"]];
  for (const [name, data] of records.people) {
    const values = fields.map((field) => utils.fieldText(field, data[field] || (Object.hasOwn(LIST_FIELDS, field) ? [] : "")));
    if (values.some(Boolean)) extra.push([name, ...values]);
    for (const medal of data.extra_medals) medals.push([name, medal[0], medal[1], medal[2], medal[3] || ""]);
  }
  return { extra: utils.writeCsv(extra), medals: utils.writeCsv(medals) };
}
