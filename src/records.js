import {
  EXTRA_FIELDS, FIRST_SORTED_YEAR, FOOTER, LIST_FIELDS, MEDALS, MEDAL_TEXTS, NATIONAL_FIRST_YEAR, PROFILE_FIELDS, RTL,
} from "./consts.js";
import { PersonSearch } from "./search.js";
import * as utils from "./utils.js";

const number = (value) => Math.trunc(parseFloat(value));

// The three files the bot never changes, parsed once per set of files.
const bases = new WeakMap();
function base(files) {
  if (bases.has(files)) return bases.get(files);
  const people = new Map(), national = new Map(), ioi = new Map();
  const person = (name) => {
    if (!people.has(name)) people.set(name, { national: [], ioi: [] });
    return people.get(name);
  };
  for (const row of utils.parseCsv(files.national)) {
    const year = utils.normalize(row.year), name = utils.normalize(row.name), medal = utils.medalToIndex(row.category);
    if (!national.has(year)) national.set(year, { people: [], counts: [0, 0, 0, 0] });
    const data = national.get(year);
    data.people.push([name, medal]);
    if (medal !== null) data.counts[medal]++;
    person(name).national.push([year, medal, data.people.length]);
  }
  const ioiYear = (year) => {
    if (!ioi.has(year)) ioi.set(year, { people: [] });
    return ioi.get(year);
  };
  for (const row of utils.parseCsv(files.ioi)) {
    const year = utils.normalize(row.year);
    for (const column in row) {
      const member = row[column];
      if (!column.startsWith("team_member_") || !utils.normalize(member)) continue;
      const entry = [utils.getIoiName(member), utils.getIoiMedal(member)];
      person(entry[0]).ioi.push([year, entry[1]]);
      ioiYear(year).people.push(entry);
    }
  }
  for (const row of utils.parseCsv(files.history)) {
    const data = ioiYear(utils.normalize(row.Year));
    const ranked = Boolean(row.Gold);
    data.host = row.Host;
    data.count = number(row.Countries);
    data.gold = ranked ? number(row.Gold) : 0;
    data.silver = ranked ? number(row.Silver) : 0;
    data.bronze = ranked ? number(row.Bronze) : 0;
    data.medalRank = ranked ? number(row["Medal Rank"]) : 0;
    data.scoreRank = ranked ? number(row["Score Rank"]) : 0;
    data.notes = utils.normalize(row.Notes);
  }
  const result = { people, national, ioi };
  bases.set(files, result);
  return result;
}

// files: { national, ioi, history } (fixed) and { medals, extra } (editable) as CSV text
export class Records {
  constructor(files, editable = files) {
    const fixed = base(files);
    this.national = fixed.national;
    this.ioi = fixed.ioi;
    this.people = new Map();
    for (const [name, data] of fixed.people) this.people.set(name, { national: data.national, ioi: data.ioi, extra_medals: [] });
    const person = (name) => {
      if (!this.people.has(name)) this.people.set(name, { national: [], ioi: [], extra_medals: [] });
      return this.people.get(name);
    };
    for (const row of utils.parseCsv(editable.medals)) {
      person(utils.normalize(row.name)).extra_medals.push([
        utils.normalize(row.year), parseInt(row.medal_index, 10), row.title, ...(utils.normalize(row.rank || "") ? [utils.normalize(row.rank)] : []),
      ]);
    }
    for (const row of utils.parseCsv(editable.extra)) {
      const data = person(utils.normalize(row.name));
      for (const field in EXTRA_FIELDS) {
        data[field] = Object.hasOwn(LIST_FIELDS, field) ? utils.splitHandles(row[field] || "") : utils.normalize(row[field] || "");
      }
    }
    this.search = new PersonSearch(this.people.keys());
  }

  getYears(competition) {
    return [...(competition === "ioi" ? this.ioi : this.national).keys()].sort().reverse();
  }

  getProfile(name) {
    const exact = this.search.getExact(name);
    name = exact.length === 1 ? exact[0] : utils.normalize(name);
    if (!this.people.has(name)) return RTL + "این فرد در دیتابیس موجود نیست" + "\n\n" + FOOTER;
    const data = this.people.get(name);
    let ret = RTL + "🔎 نتیجهٔ جست‌وجو برای «" + utils.escape(name) + "»" + "\n\n" + RTL + "👤 " + utils.escape(name) + "\n";
    for (const medal of data.national) {
      ret += RTL + "• سال " + medal[0] + " | " + "INOI" + " | " + MEDAL_TEXTS[medal[1]];
      if (parseInt(medal[0], 10) >= FIRST_SORTED_YEAR) {
        const counts = this.national.get(medal[0]).counts;
        let rank = medal[2];
        for (let i = 0; i < Math.min(medal[1], 3); i++) rank -= counts[i];
        ret += " " + rank;
      }
      ret += "\n";
    }
    for (const medal of data.ioi) ret += RTL + "• سال " + medal[0] + " | " + "IOI" + " | " + MEDAL_TEXTS[medal[1]] + "\n";
    for (const medal of data.extra_medals) ret += RTL + "• سال " + medal[0] + " | " + utils.escape(medal[2]) + " | " + MEDAL_TEXTS[medal[1]] + (medal[3] ? " " + medal[3] : "") + "\n";
    for (const field of PROFILE_FIELDS) {
      if (data[field] && data[field].length) ret += RTL + "\n" + EXTRA_FIELDS[field] + ": " + utils.fieldHtml(field, data[field], name) + "\n";
    }
    return ret + "\n" + FOOTER;
  }

  // results in other competitions, the only ones that can be edited
  getExtraMedals(name) {
    return (this.people.get(utils.normalize(name)) || { extra_medals: [] }).extra_medals;
  }

  getExtra(name) {
    const data = this.people.get(utils.normalize(name)) || {};
    const extra = {};
    for (const field in EXTRA_FIELDS) extra[field] = data[field] || (Object.hasOwn(LIST_FIELDS, field) ? [] : "");
    return extra;
  }

  getIoi(year) {
    year = utils.normalize(year);
    if (!this.ioi.has(year)) return RTL + "این سال در دیتابیس موجود نیست" + "\n\n" + FOOTER;
    const data = this.ioi.get(year);
    let ret = RTL + "🌍 نتایج IOI بین‌المللی " + year + "\n\n";
    for (const medal of data.people) ret += RTL + MEDAL_TEXTS[medal[1]] + " — " + medal[0] + "\n";
    ret += "\n" + RTL + "🌍 میزبان: " + data.host + " " + utils.getFlag(data.host) + "\n";
    ret += "\n" + RTL + "👥 کشورها: " + data.count + "\n";
    if (data.medalRank > 0) {
      ret += "\n" + RTL + "🏅 مدال‌ها: " + MEDALS[0] + " " + data.gold + " | " + MEDALS[1] + " " + data.silver + " | " + MEDALS[2] + " " + data.bronze + "\n";
      ret += "\n" + RTL + "📈 رتبهٔ مدال: " + data.medalRank + " | " + "رتبهٔ امتیاز: " + data.scoreRank + "\n";
    }
    if (data.notes) ret += "\n" + RTL + "📝 یادداشت: " + data.notes + "\n";
    return ret + "\n" + FOOTER;
  }

  getNational(year) {
    year = utils.nationalYear(year);
    if (!this.national.has(year)) return RTL + "این سال در دیتابیس موجود نیست" + "\n\n" + FOOTER;
    const data = this.national.get(year);
    let ret = RTL + "🏅 نتایج INOI ملی " + year + " (دورهٔ " + (parseInt(year, 10) - NATIONAL_FIRST_YEAR) + ")" + "\n";
    ret += "\n" + RTL + "🏅 مدال‌ها: " + data.counts.map((count, index) => MEDALS[index] + " " + count).join(" | ") + "\n\n";
    for (const medal of data.people) ret += RTL + MEDAL_TEXTS[medal[1]] + " — " + medal[0] + "\n";
    return ret + "\n" + FOOTER;
  }
}
