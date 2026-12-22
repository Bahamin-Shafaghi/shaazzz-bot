// CPU cost of the heavy paths: node bench.js
import { readFileSync } from "node:fs";
import { Records } from "./src/records.js";
import { files } from "./test/helpers.js";

const queries = Object.keys(JSON.parse(readFileSync(new URL("test/expected.json", import.meta.url), "utf8")).search);
const data = files();
let start = performance.now();
for (let i = 0; i < 20; i++) new Records(data);
console.log("build records: " + ((performance.now() - start) / 20).toFixed(2) + " ms");
const records = new Records(data);
const times = queries.map((query) => {
  const begin = performance.now();
  records.search.getMatching(query);
  return performance.now() - begin;
}).sort((a, b) => a - b);
console.log("search: median " + times[times.length >> 1].toFixed(2) + " ms, p99 " + times[Math.floor(times.length * 0.99)].toFixed(2) + " ms, max " + times[times.length - 1].toFixed(2) + " ms");
