import {
  EXTRA_MEDALS_FILE, IOI_HISTORY_FILE, IOI_RECORDS_FILE, NATIONAL_RECORDS_FILE, PERSON_EXTRA_FILE, SITE_DATA_URL, SITE_KEY,
} from "./consts.js";
import { Records } from "./records.js";

// file key -> [file name in the site repository, a column its header must have]
const SOURCES = {
  national: [NATIONAL_RECORDS_FILE, "category"],
  ioi: [IOI_RECORDS_FILE, "team_member_1"],
  history: [IOI_HISTORY_FILE, "Host"],
  medals: [EXTRA_MEDALS_FILE, "medal_index"],
  extra: [PERSON_EXTRA_FILE, "highschool"],
};

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const content = (text) => text.replace(/^\ufeff/, "");
const same = (a, b) => Object.keys(SOURCES).every((key) => content(a[key]) === content(b[key]));

let cache = null; // { raw, files }: keeps one object per stored copy, so parsed records stay cached

// The data files the bot works from: the site's current ones once they differ from the bundled copy.
export async function currentFiles(kv, bundled) {
  const raw = await kv.get(SITE_KEY);
  if (!raw) return bundled;
  if (!cache || cache.raw !== raw) {
    const files = JSON.parse(raw);
    cache = { raw, files: same(files, bundled) ? bundled : files };
  }
  return cache.files;
}

// Run on a schedule: copies the site repository's data files into KV when they have changed.
export async function syncSite(kv, source = SITE_DATA_URL) {
  const files = {};
  for (const key in SOURCES) {
    const response = await fetch(source + "/" + SOURCES[key][0]);
    if (!response.ok) throw new Error(SOURCES[key][0] + ": " + response.status);
    files[key] = decoder.decode(await response.arrayBuffer());
    const header = content(files[key]).split(/\r?\n/, 1)[0].split(",");
    if (!header.includes(SOURCES[key][1])) throw new Error(SOURCES[key][0] + ": unexpected header");
  }
  const raw = await kv.get(SITE_KEY);
  if (raw && same(JSON.parse(raw), files)) return false;
  const records = new Records(files);
  if (!records.national.size || !records.ioi.size) throw new Error("site data is empty");
  await kv.put(SITE_KEY, JSON.stringify(files));
  return true;
}
