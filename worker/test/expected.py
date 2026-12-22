"""Dump the Python bot's outputs so test/parity.test.js can compare the Worker against them.

Run from the repo root: .venv/bin/python worker/test/expected.py > worker/test/expected.json
"""
import json
import random
import shutil
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

import edit as editor
import utils
from records import recordLoader

random.seed(7)
tmp = Path(tempfile.mkdtemp())
shutil.copytree(ROOT / "data", tmp / "data")
records = recordLoader(tmp / "data")
names = list(records.person_data)

queries = []
for name in names:
    words = name.split()
    queries += [name, words[0], words[-1], " ".join(reversed(words)), name.replace(" ", "")]
    if len(name) > 4:
        i = random.randrange(len(name))
        queries += [name[:i] + name[i + 1:], name[:len(name) // 2]]
queries = sorted(set(queries))
random.shuffle(queries)
queries = queries[:1500] + ["", " ", "zzz", "علی", "محمد", "tourist", "۱۲۳", "a"]

years = records.get_years("national") + records.get_years("ioi") + ["35", "۳۵", "0", "1", "abc", "", "1300", "2030", " 1404 "]

out = {
    "names": names,
    "profiles": {name: records.get_profile(name) for name in names + ["نیست", " بهامین شفقی ", "بهامين شفقي"]},
    "extra": {name: records.get_extra(name) for name in names[:200]},
    "national": {year: records.get_national(year) for year in years},
    "ioi": {year: records.get_ioi(year) for year in years},
    "years": {c: records.get_years(c) for c in ("national", "ioi")},
    "search": {q: [records.search.get_exact(q), records.search.has_person(q), records.search.get_matching(q)] for q in queries},
}

user = SimpleNamespace(id=42, username="some_user")
anonymous = SimpleNamespace(id=7, username=None)
edits = [
    (user, names[0], {"highschool": "علامه حلی 1", "note": 'a, "b" & <c>'}, []),
    (anonymous, names[5], {"codeforces": ["tourist", "Benq"], "linkedin": "https://linkedin.com/in/x"}, [["2024", 1, "APIO"]]),
    (user, names[9], {}, [["2020", 4, "IOI | team"], ["2021", 0, "ICPC, World Finals"]]),
    (user, "فرد جدید", {"university": "شریف", "note": "x"}, []),
    (user, names[0], {"highschool": "فرزانگان 2"}, []),
]
out["reviews"] = []
for who, name, changes, medals in edits:
    text = editor.review_text(who, name, changes, medals)
    out["reviews"].append({"user": vars(who), "name": name, "changes": changes, "medals": medals, "html": text})
    if changes:
        editor.apply_changes(records, name, changes)
    for medal in medals:
        editor.add_medal(records, name, *medal)
editor.reload_records(records)
out["files"] = {
    "extra": (tmp / "data" / "person_extra.csv").read_bytes().decode("utf-8"),
    "medals": (tmp / "data" / "extra_medals.csv").read_bytes().decode("utf-8"),
}
reloaded = recordLoader(tmp / "data")
out["after"] = {name: reloaded.get_profile(name) for name in [e[1] for e in edits]}
json.dump(out, sys.stdout, ensure_ascii=False)
