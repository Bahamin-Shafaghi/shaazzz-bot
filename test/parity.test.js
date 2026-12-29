import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { REJECT_HINT, RTL } from "../src/consts.js";
import * as editor from "../src/edit.js";
import { Records } from "../src/records.js";
import { textHtml } from "../src/telegram.js";
import { escape, parseCsv, writeCsv } from "../src/utils.js";
import { files, parseHtml } from "./helpers.js";

const expected = JSON.parse(readFileSync(new URL("expected.json", import.meta.url), "utf8"));
const records = new Records(files());

// The Python bot has only the first columns of the two editable files.
const LEGACY_FIELDS = ["highschool", "university", "codeforces", "linkedin", "note"];
const legacyExtra = (extra) => Object.fromEntries(LEGACY_FIELDS.map((field) => [field, extra[field]]));
function legacyCsv(text, columns) {
  const head = text.slice(1).split("\r\n")[0].split(",").slice(0, columns);
  return writeCsv([head, ...parseCsv(text).map((row) => head.map((name) => row[name]))]);
}

test("people, profiles and extra fields", () => {
  assert.deepEqual([...records.people.keys()], expected.names);
  for (const name in expected.profiles) assert.equal(records.getProfile(name), expected.profiles[name], name);
  for (const name in expected.extra) assert.deepEqual(legacyExtra(records.getExtra(name)), expected.extra[name], name);
});

test("national and IOI years", () => {
  for (const competition of ["national", "ioi"]) assert.deepEqual(records.getYears(competition), expected.years[competition]);
  for (const year in expected.national) assert.equal(records.getNational(year), expected.national[year], year);
  for (const year in expected.ioi) assert.equal(records.getIoi(year), expected.ioi[year], year);
});

test("search", () => {
  for (const query in expected.search) {
    const [exact, has, matching] = expected.search[query];
    assert.deepEqual(records.search.getExact(query), exact, query);
    assert.equal(records.search.hasPerson(query), has, query);
    assert.deepEqual(records.search.getMatching(query), matching, query);
  }
});

test("review messages, approval and the written files", () => {
  const edited = new Records(files());
  for (const review of expected.reviews) {
    // the Python bot has no /disapprove hint
    const html = editor.reviewText(review.user, review.name, review.changes, review.medals).replace("\n" + RTL + REJECT_HINT, "");
    assert.equal(html, review.html);
    const message = parseHtml(html);
    assert.equal(textHtml(message.text, message.entities, 0, escape), html);
    const [name, changes, medals, removals] = editor.parseReview(message.text);
    assert.deepEqual(removals, []);
    assert.equal(name, review.name);
    assert.deepEqual(changes, review.changes);
    assert.deepEqual(medals, review.medals);
    if (Object.keys(changes).length) editor.applyChanges(edited, name, changes);
    for (const medal of medals) editor.addMedal(edited, name, ...medal);
  }
  const written = editor.editableFiles(edited);
  assert.equal(legacyCsv(written.extra, 6), expected.files.extra);
  assert.equal(legacyCsv(written.medals, 4), expected.files.medals);
  const reloaded = new Records(files(), written);
  for (const name in expected.after) assert.equal(reloaded.getProfile(name), expected.after[name], name);
});
