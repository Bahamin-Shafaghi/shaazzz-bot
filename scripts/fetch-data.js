// Downloads the result CSVs from the site repository into data/, where the Worker bundles them from.
import { mkdir, writeFile } from "node:fs/promises";

const SOURCE = process.env.DATA_SOURCE || "https://raw.githubusercontent.com/shaazzz/site/main/data/results";
const FILES = ["national_records.csv", "ioi_records.csv", "ioi_history.csv", "person_extra.csv", "extra_medals.csv"];
const TARGET = new URL("../data/", import.meta.url);

await mkdir(TARGET, { recursive: true });
for (const name of FILES) {
  const response = await fetch(SOURCE + "/" + name);
  if (!response.ok) throw new Error(name + ": " + response.status);
  await writeFile(new URL(name, TARGET), Buffer.from(await response.arrayBuffer()));
}
