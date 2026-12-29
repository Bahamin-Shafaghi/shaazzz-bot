export const YEARS_PER_ROW = 4;
export const NATIONAL_FIRST_YEAR = 1369; // year of دوره 0; دوره N was held in NATIONAL_FIRST_YEAR + N
export const FOOTER = "📣 https://t.me/shaazzz\n🌐 https://shaazzz.ir";
export const CODEFORCES_URL = "https://codeforces.com/profile/";
export const HANDLE_SEPARATOR = " ، ";
export const MEDALS = ["🥇", "🥈", "🥉", "🎖"];
export const MEDAL_TEXTS = ["🥇 طلا", "🥈 نقره", "🥉 برنز", "🎖 دیپلم افتخار", "عضو تیم"];
export const CATEGORIES = ["gold", "silver", "bronze", "honorable_mention"];
export const NATIONAL_RECORDS_FILE = "national_records.csv";
export const IOI_RECORDS_FILE = "ioi_records.csv";
export const IOI_HISTORY_FILE = "ioi_history.csv";
export const PERSON_EXTRA_FILE = "person_extra.csv";
export const EXTRA_MEDALS_FILE = "extra_medals.csv";
export const CHANGES_FILE = "changes.txt";
export const FIRST_SORTED_YEAR = 1386;
export const MATCHING_THRESHOLD = 0.6;
export const MATCHING_COUNT = 5;
// Columns of person_extra.csv, in file order.
export const EXTRA_FIELDS = {
  highschool: "🏫 دبیرستان",
  university: "🎓 رشته و دانشگاه",
  codeforces: "💻 هندل کدفورسز",
  linkedin: "🔗 لینکدین",
  note: "📝 یادداشت",
  atcoder: "💻 هندل AtCoder",
  quera: "💻 هندل Quera",
  leetcode: "💻 هندل LeetCode",
  codechef: "💻 هندل CodeChef",
  github: "🐙 گیت‌هاب",
  website: "🌐 وب‌سایت",
  telegram: "📢 کانال تلگرام",
  blog: "✍️ بلاگ",
};
// Fields holding a list. The value is an account name appended to the address, or a full address when it is "".
export const LIST_FIELDS = {
  codeforces: CODEFORCES_URL,
  atcoder: "https://atcoder.jp/users/",
  quera: "https://quera.org/profile/",
  leetcode: "https://leetcode.com/u/",
  codechef: "https://www.codechef.com/users/",
  github: "https://github.com/",
  website: "",
  telegram: "https://t.me/",
  blog: "",
};
export const INFO_FIELDS = ["highschool", "university", "note"];
export const NAMED_LINK_FIELDS = ["quera"];
export const JUDGE_FIELDS = ["codeforces", "atcoder", "quera", "leetcode", "codechef"];
export const LINK_FIELDS = ["linkedin", "github", "website", "telegram", "blog"];
export const PROFILE_FIELDS = ["highschool", "university", ...JUDGE_FIELDS, ...LINK_FIELDS, "note"];
export const MAX_LIST_ITEMS = 10;
export const MAX_TEXT_LENGTH = 300;
export const MAX_TITLE_LENGTH = 100;
// labels of earlier versions, still read from review messages sent before the change
export const OLD_LABELS = { "🎓 دانشگاه": "university" };
export const RANK_PREFIX = "رتبه ";
export const RTL = "\u200f";
export const COUNTRY_CODES = {
  "Argentina": "AR", "Australia": "AU", "Azerbaijan": "AZ", "Bolivia": "BO",
  "Bulgaria": "BG", "Canada": "CA", "China": "CN", "Croatia": "HR",
  "Egypt": "EG", "Finland": "FI", "Germany": "DE", "Greece": "GR",
  "Hungary": "HU", "Indonesia": "ID", "Iran": "IR", "Italy": "IT",
  "Japan": "JP", "Kazakhstan": "KZ", "Mexico": "MX", "Netherlands": "NL",
  "Poland": "PL", "Portugal": "PT", "Russia": "RU", "Singapore": "SG",
  "South Africa": "ZA", "South Korea": "KR", "Sweden": "SE", "Taiwan": "TW",
  "Thailand": "TH", "Turkey": "TR", "United States": "US", "Uzbekistan": "UZ",
};

export const SEARCH_WORD = "جستجو";
export const IOI_WORD = "جهانی";
export const NATIONAL_WORD = "ملی";

export const REVIEW_TITLE = "📝 درخواست ویرایش";
export const NAME_PREFIX = "👤 فرد: ";
export const USER_PREFIX = "🆔 کاربر: ";
export const MEDAL_PREFIX = "🎖 مدال جدید: ";
export const REMOVE_PREFIX = "🗑 حذف مدال: ";
export const APPROVE_HINT = "برای تأیید، به این پیام پاسخ دهید: /approve";
export const APPROVED_MARK = "✅ تأیید شد";
export const REJECT_HINT = "برای رد: /disapprove";
export const REJECTED_MARK = "❌ رد شد";

// KV keys
export const DATA_KEY = "data";
export const CHANGES_KEY = "changes";
export const PENDING_KEY = "pending";
export const MAX_PENDING_SHOWN = 50;
export const SITE_KEY = "site";
export const SITE_DATA_URL = "https://raw.githubusercontent.com/shaazzz/site/main/data/results";
export const EDITING_PREFIX = "editing:";
export const EDITING_TTL = 7 * 24 * 3600;
