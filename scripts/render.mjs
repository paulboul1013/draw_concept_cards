#!/usr/bin/env node
// 把 card.json 渲染成 1200×1200 PNG 與 360px 縮圖，並回報版面問題。
// 只用 Node 內建模組，透過 Chrome DevTools Protocol 操作 headless Chrome。
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildHtml, CardError } from "./layout.mjs";

const SIZE = 1200;
const THUMB = 360;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const USAGE = `用法：node render.mjs <card.json | 資料夾>... [選項]

  資料夾會處理其中所有 *.json，依檔名排序，視為一套系列並自動填頁碼。
  多個 JSON 檔一起傳入時同樣視為系列。

選項：
  --out <資料夾>   輸出位置（預設與 JSON 同一個資料夾）
  --scale <倍數>   原圖解析度倍數，例如 2 輸出 2400×2400（預設 1）
  --keep-html      另外保留組好的 HTML，方便除錯或手動微調
  --json           以 JSON 輸出檢查結果
  -h, --help       顯示說明

結束碼：0 沒有錯誤；1 有版面錯誤（✗）；2 輸入或環境有問題。`;

function parseArgs(argv) {
  const opt = { inputs: [], out: null, scale: 1, keepHtml: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") { console.log(USAGE); process.exit(0); }
    else if (a === "--out") opt.out = argv[++i];
    else if (a === "--scale") opt.scale = Number(argv[++i]);
    else if (a === "--keep-html") opt.keepHtml = true;
    else if (a === "--json") opt.json = true;
    else if (a.startsWith("-")) throw new CardError(`不認得的選項 ${a}`);
    else opt.inputs.push(a);
  }
  if (!opt.inputs.length) throw new CardError(USAGE);
  if (!(opt.scale > 0 && opt.scale <= 4)) throw new CardError("--scale 要介於 0 到 4 之間");
  return opt;
}

function collectCards(inputs) {
  const files = [];
  for (const input of inputs) {
    if (!fs.existsSync(input)) throw new CardError(`找不到 ${input}`);
    if (fs.statSync(input).isDirectory()) {
      fs.readdirSync(input).filter((f) => f.endsWith(".json")).sort()
        .forEach((f) => files.push(path.resolve(input, f)));
    } else files.push(path.resolve(input));
  }
  if (!files.length) throw new CardError("沒有找到任何 .json 卡片");
  const series = files.length > 1;
  return files.map((file, i) => {
    let card;
    try { card = JSON.parse(fs.readFileSync(file, "utf8")); }
    catch (e) { throw new CardError(`${file}：JSON 格式錯誤（${e.message}）`); }
    if (series) card.progress = { index: i, total: files.length };
    if (series && card.page == null) {
      const w = String(files.length).length < 2 ? 2 : String(files.length).length;
      card.page = `${String(i + 1).padStart(w, "0")} / ${String(files.length).padStart(w, "0")}`;
    }
    return { file, card };
  });
}

function fontWarnings() {
  let list = "";
  try { list = execFileSync("fc-list", [], { encoding: "utf8" }); } catch { return ["找不到 fc-list，無法確認字型"]; }
  const warns = [];
  if (!/Noto Sans (CJK )?TC|Source Han Sans TC/.test(list)) warns.push("系統沒有 Noto Sans TC／Noto Sans CJK TC，中文會用備援字型");
  else if (!/(Noto Sans (CJK )?TC|Source Han Sans TC)[^\n]*Bold/.test(list) && !/NotoSansCJK-Bold/.test(list)) warns.push("中文字型沒有 Bold 字重，標題會是假粗體");
  if (!/Noto Color Emoji/.test(list)) warns.push("系統沒有 Noto Color Emoji，emoji 可能顯示成方塊");
  return warns;
}

function findChrome() {
  const names = [process.env.CHROME, "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"].filter(Boolean);
  for (const n of names) {
    if (path.isAbsolute(n) && fs.existsSync(n)) return n;
    try { return execFileSync("which", [n], { encoding: "utf8" }).trim(); } catch { /* 試下一個 */ }
  }
  throw new CardError("找不到 Chrome／Chromium，請安裝或用 CHROME 環境變數指定路徑");
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.seq = 0;
    this.pending = new Map();
    this.waiters = [];
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const { resolve, reject } = this.pending.get(m.id);
        this.pending.delete(m.id);
        m.error ? reject(new Error(m.error.message)) : resolve(m.result);
      } else if (m.method) {
        this.waiters = this.waiters.filter((w) => (w.method === m.method ? (w.resolve(m.params), false) : true));
      }
    };
  }
  open() {
    return new Promise((resolve, reject) => { this.ws.onopen = resolve; this.ws.onerror = () => reject(new Error("無法連上 Chrome DevTools")); });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  once(method, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`等待 ${method} 逾時`)), timeout);
      this.waiters.push({ method, resolve: (p) => { clearTimeout(t); resolve(p); } });
    });
  }
  close() { this.ws.close(); }
}

async function launchChrome() {
  const bin = findChrome();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "concept-cards-"));
  const proc = spawn(bin, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--mute-audio",
    "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0",
    `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  const portFile = path.join(profile, "DevToolsActivePort");
  let port;
  for (let i = 0; i < 150 && !port; i++) {
    await sleep(100);
    if (fs.existsSync(portFile)) port = fs.readFileSync(portFile, "utf8").split("\n")[0].trim() || undefined;
  }
  const stop = () => { proc.kill(); fs.rmSync(profile, { recursive: true, force: true }); };
  if (!port) { stop(); throw new CardError("Chrome 沒有在 15 秒內啟動"); }
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  return { cdp, profile, stop };
}

async function renderOne(cdp, html, htmlPath, scale) {
  fs.writeFileSync(htmlPath, html);
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: SIZE, height: SIZE, deviceScaleFactor: scale, mobile: false });
  const loaded = cdp.once("Page.loadEventFired");
  await cdp.send("Page.navigate", { url: pathToFileURL(htmlPath).href });
  await loaded;
  const res = await cdp.send("Runtime.evaluate", { expression: "window.__runChecks()", awaitPromise: true, returnByValue: true });
  if (res.exceptionDetails) throw new Error(`版面檢查執行失敗：${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
  const clip = (s) => ({ x: 0, y: 0, width: SIZE, height: SIZE, scale: s });
  const full = await cdp.send("Page.captureScreenshot", { format: "png", clip: clip(1) });
  const thumb = await cdp.send("Page.captureScreenshot", { format: "png", clip: clip(THUMB / SIZE / scale) });
  return { issues: res.result.value, full: Buffer.from(full.data, "base64"), thumb: Buffer.from(thumb.data, "base64") };
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  const cards = collectCards(opt.inputs);
  const envWarnings = fontWarnings();
  const prepared = cards.map(({ file, card }) => ({ file, html: buildHtml(card, { dir: path.dirname(file), file: path.basename(file) }) }));

  const { cdp, profile, stop } = await launchChrome();
  const results = [];
  try {
    for (const { file, html } of prepared) {
      const outDir = path.resolve(opt.out || path.dirname(file));
      fs.mkdirSync(outDir, { recursive: true });
      const base = path.basename(file, ".json");
      const htmlPath = opt.keepHtml ? path.join(outDir, `${base}.html`) : path.join(profile, `${base}.html`);
      const r = await renderOne(cdp, html, htmlPath, opt.scale);
      const png = path.join(outDir, `${base}.png`);
      const thumb = path.join(outDir, `${base}-thumb.png`);
      fs.writeFileSync(png, r.full);
      fs.writeFileSync(thumb, r.thumb);
      results.push({ card: file, png, thumb, html: opt.keepHtml ? htmlPath : null, issues: r.issues });
    }
  } finally {
    cdp.close();
    stop();
  }

  const errors = results.reduce((n, r) => n + r.issues.filter((i) => i.level === "error").length, 0);
  if (opt.json) {
    console.log(JSON.stringify({ environment: envWarnings, results }, null, 2));
  } else {
    envWarnings.forEach((w) => console.log(`⚠ 環境：${w}`));
    for (const r of results) {
      console.log(`\n${path.relative(process.cwd(), r.card) || r.card}`);
      console.log(`  → ${r.png}`);
      console.log(`  → ${r.thumb}`);
      if (r.html) console.log(`  → ${r.html}`);
      if (!r.issues.some((i) => i.level !== "info")) console.log("  ✓ 沒有發現版面問題");
      for (const i of r.issues) console.log(`  ${{ error: "✗", warn: "⚠", info: "ℹ" }[i.level]} [${i.kind}] ${i.where}：${i.msg}`);
    }
    const warns = results.reduce((n, r) => n + r.issues.filter((i) => i.level === "warn").length, 0);
    console.log(`\n共 ${results.length} 張，${errors} 個錯誤，${warns} 個警告`);
  }
  process.exitCode = errors ? 1 : 0;
}

main().catch((e) => {
  console.error(e instanceof CardError ? e.message : e.stack || String(e));
  process.exitCode = 2;
});
