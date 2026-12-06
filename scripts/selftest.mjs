#!/usr/bin/env node
// 自我測試：範例卡必須零錯誤；tests/broken 必須抓到每一種預期的問題。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RENDER = path.join(ROOT, "scripts/render.mjs");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "concept-cards-test-"));

function run(card) {
  let stdout;
  try {
    stdout = execFileSync("node", [RENDER, card, "--json", "--out", out], { encoding: "utf8" });
  } catch (e) {
    if (e.status !== 1) throw e;
    stdout = e.stdout;
  }
  return JSON.parse(stdout).results[0].issues;
}

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failed++; };

const examples = path.join(ROOT, "examples");
for (const d of fs.readdirSync(examples).sort()) {
  const dir = path.join(examples, d);
  const single = path.join(dir, "card.json");
  const cards = fs.existsSync(single) ? [single]
    : fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => path.join(dir, f));
  for (const card of cards) {
    const issues = run(card).filter((i) => i.level !== "info");
    check(issues.length === 0, `examples/${d}/${path.basename(card)} 沒有錯誤或警告${issues.length ? `（實際：${issues.map((i) => i.kind).join("、")}）` : ""}`);
  }
}

const pts = run(path.join(ROOT, "tests/points-svg/card.json")).filter((i) => i.level !== "info");
check(pts.length === 0, `tests/points-svg 沒有錯誤或警告${pts.length ? `（實際：${pts.map((i) => `${i.kind} ${i.msg}`).join("；")}）` : ""}`);

const broken = run(path.join(ROOT, "tests/broken/card.json"));
const kinds = new Set(broken.map((i) => i.kind));
const expected = {
  overflow: "標題、生活欄或範例列超出框",
  font: "SVG 內字級太小",
  cross: "線條穿過文字",
  "text-overlap": "文字互相重疊",
  clip: "文字超出 viewBox",
};
for (const [kind, desc] of Object.entries(expected)) check(kinds.has(kind), `tests/broken 抓到 ${kind}（${desc}）`);
const crossed = broken.filter((i) => i.kind === "cross").map((i) => i.msg).join(" ");
check(/箭頭穿過/.test(crossed), "線條穿過「箭頭穿過這段文字」");
check(/色塊太窄/.test(crossed), "色塊外框切過「色塊太窄了」");

fs.rmSync(out, { recursive: true, force: true });
console.log(failed ? `\n${failed} 項失敗` : "\n全部通過");
process.exitCode = failed ? 1 : 0;
