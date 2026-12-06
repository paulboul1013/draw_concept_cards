// 把 card.json 的內容組成一頁 HTML。三種卡型：concept、compare、flow。
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSS = fs.readFileSync(path.join(ROOT, "templates/card.css"), "utf8");
const CHECKS = fs.readFileSync(path.join(ROOT, "templates/checks.js"), "utf8");
const COLORS = ["blue", "mint", "apricot", "purple", "yellow", "white"];

export class CardError extends Error {}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// 行內標記：`code` 用等寬字（其中的箭頭改回無襯線字），**粗體**
// 箭頭與 ∞ 在等寬字型裡很小，一律改回無襯線字
const sansArrows = (s) => s.replace(/[→←↑↓⇒∞]/g, (a) => `<span class="sans">${a}</span>`);

export function md(s) {
  return esc(s)
    .replace(/`([^`]+)`/g, (_, c) => `<code>${sansArrows(c)}</code>`)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

const lines = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

function need(card, key, file) {
  const v = key.split(".").reduce((o, k) => (o == null ? o : o[k]), card);
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) throw new CardError(`${file}：缺少欄位 ${key}`);
  return v;
}

function color(c, file) {
  if (c == null) return "white";
  if (!COLORS.includes(c)) throw new CardError(`${file}：顏色 "${c}" 不在 ${COLORS.join("、")} 之中`);
  return c;
}

function loadSvg(spec, baseDir, file) {
  if (!spec) throw new CardError(`${file}：缺少技術圖 SVG`);
  let src = spec.trim().startsWith("<") ? spec : null;
  if (!src) {
    const p = path.resolve(baseDir, spec);
    if (!fs.existsSync(p)) throw new CardError(`${file}：找不到技術圖 ${p}`);
    src = fs.readFileSync(p, "utf8");
  }
  src = src.replace(/<\?xml[^>]*\?>/, "").replace(/<!DOCTYPE[^>]*>/i, "").trim();
  if (!/^<svg[\s>]/.test(src)) throw new CardError(`${file}：技術圖必須是 <svg> 開頭`);
  if (!/viewBox=/.test(src.slice(0, src.indexOf(">")))) throw new CardError(`${file}：技術圖的 <svg> 需要 viewBox，模板才能縮放`);
  // 移除寫死的寬高，交給模板縮放
  return src.replace(/^<svg([^>]*)>/, (_, attrs) => `<svg${attrs.replace(/\s(width|height)="[^"]*"/g, "")}>`);
}

function title(card, file) {
  let t = md(need(card, "title", file));
  for (const hl of lines(card.highlight)) {
    const h = md(hl);
    if (!t.includes(h)) throw new CardError(`${file}：highlight "${hl}" 不在標題裡`);
    t = t.replace(h, `<mark>${h}</mark>`);
  }
  return t;
}

function progress(card) {
  const p = card.progress;
  if (!p || p.total < 2) return "";
  const dots = Array.from({ length: p.total }, (_, i) => `<i class="${i < p.index ? "done" : i === p.index ? "now" : ""}"></i>`).join("");
  return `<span class="dots" aria-hidden="true">${dots}</span>`;
}

function head(card, file) {
  const stage = card.stage ? `<span class="stage">${md(card.stage)}</span>` : "";
  const top = card.section || card.page || card.stage
    ? `<header class="top"><span class="section">${stage}${md(card.section || "")}</span><span class="pageno">${progress(card)}${esc(card.page || "")}</span></header>`
    : "";
  const sub = card.subtitle ? `<p class="subtitle" data-fit="x" data-name="副標">${md(card.subtitle)}</p>` : "";
  return `${top}<h1 data-fit="x" data-name="標題">${title(card, file)}</h1>${sub}`;
}

function bottom(card) {
  const body = lines(card.body).length
    ? `<div class="body" data-name="正文">${lines(card.body).map((l) => `<div>${md(l)}</div>`).join("")}</div>`
    : "";
  const ex = lines(card.example).length
    ? `<div class="example" data-name="範例列"><span class="badge">${esc(card.example_label || "範例")}</span><div class="ex-lines" data-fit data-name="範例列">${lines(card.example).map((l) => `<div data-fit="x" data-oneline>${md(l)}</div>`).join("")}</div></div>`
    : "";
  return `${body}${ex}<footer class="foot">${md(card.signature || "")}</footer>`;
}

function lifeLines(life) {
  return `<div class="lines">${lines(life.lines).map((l) => `<div data-fit="x" data-oneline data-name="生活欄">${md(l)}</div>`).join("")}</div>`;
}

function concept(card, dir, file) {
  const life = need(card, "life", file);
  const lookup = life.lookup
    ? `<div class="lookup"><div class="lk-title">${md(life.lookup.title || "")}</div>${lines(life.lookup.rows).map((r) => {
        const row = typeof r === "string" ? { text: r } : r;
        return `<div class="lk-row${row.highlight ? " hl c-apricot" : ""}" data-fit="x" data-name="生活欄對照">${md(row.text)}</div>`;
      }).join("")}</div>`
    : "";
  return `<section class="canvas">
    <div class="panel life" data-fit data-name="生活欄"><div class="label">${esc(life.label || "生活")}</div>
      ${life.emoji ? `<div class="emoji">${esc(life.emoji)}</div>` : ""}${lifeLines(life)}${lookup}</div>
    <div class="panel tech" data-name="技術欄"><div class="label">${esc(card.tech_label || "技術")}</div>
      <div class="svgbox" data-name="技術圖">${loadSvg(need(card, "tech", file), dir, file)}</div></div>
  </section>`;
}

function compare(card, dir, file) {
  const items = need(card, "life.items", file);
  const rows = need(card, "rows", file);
  if (items.length !== 2 || rows.length !== 2) throw new CardError(`${file}：比較卡的 life.items 與 rows 都要剛好兩項`);
  return `<section class="canvas">
    <div class="panel life" data-fit data-name="生活欄"><div class="label">${esc(card.life.label || "生活")}</div><div class="items">
      ${items.map((it) => `<div class="item">${it.emoji ? `<div class="emoji">${esc(it.emoji)}</div>` : ""}<span class="tag c-${color(it.color, file)}">${md(it.name)}</span><div class="line" data-name="生活欄">${md(it.line || "")}</div></div>`).join("")}
    </div></div>
    <div class="panel tech rows" data-name="技術欄"><div class="label">${esc(card.tech_label || "技術")}</div>
      ${rows.map((r, i) => `<div class="row"><span class="tag c-${color(r.color, file)}">${md(r.name)}</span><div class="svgbox" data-name="技術圖第 ${i + 1} 列">${loadSvg(r.tech, dir, file)}</div></div>`).join("")}
    </div>
  </section>`;
}

const ARROW = `<svg viewBox="0 0 40 22"><line x1="2" y1="11" x2="28" y2="11" stroke="#202024" stroke-width="3"/><path d="M26 3 L38 11 L26 19 z" fill="#202024"/></svg>`;

function flow(card, dir, file) {
  const steps = need(card, "steps", file);
  const n = steps.length;
  if (n < 2 || n > 8) throw new CardError(`${file}：流程卡要 2–8 步，現在是 ${n} 步`);
  const twoRows = n > 4;
  const cols = twoRows ? Math.ceil(n / 2) : n;
  const colTpl = Array.from({ length: cols }, () => "minmax(0, 1fr)").join(" 44px ");
  const rowTpl = twoRows ? "minmax(0, 1fr) 44px minmax(0, 1fr)" : "minmax(0, 1fr)";
  const cells = [];
  steps.forEach((s, i) => {
    const top = !twoRows || i < cols;
    const k = top ? i : i - cols;
    const col = top ? k : cols - 1 - k; // 下排由右向左
    const gc = 2 * col + 1, gr = top ? 1 : 3;
    cells.push(`<div class="step c-${color(s.color, file)}" style="grid-column:${gc};grid-row:${gr}" data-fit data-name="第 ${i + 1} 步">
      <span class="num">${i + 1}</span>${s.icon ? `<div class="icon">${esc(s.icon)}</div>` : ""}
      <div class="action" data-fit="x" data-oneline data-name="第 ${i + 1} 步">${md(need(s, "action", `${file} 第 ${i + 1} 步`))}</div>
      ${s.result ? `<div class="result">${md(s.result)}</div>` : ""}${s.note ? `<div class="note">${md(s.note)}</div>` : ""}</div>`);
    if (i === n - 1) return;
    if (top && k === cols - 1) cells.push(`<div class="conn down" style="grid-column:${gc};grid-row:2">${ARROW}</div>`);
    else if (top) cells.push(`<div class="conn" style="grid-column:${gc + 1};grid-row:1">${ARROW}</div>`);
    else cells.push(`<div class="conn left" style="grid-column:${gc - 1};grid-row:3">${ARROW}</div>`);
  });
  return `<section class="canvas">
    <div class="panel full" data-name="流程"><div class="label">${esc(card.flow_label || "流程")}</div>
      <div class="steps" style="grid-template-columns:${colTpl};grid-template-rows:${rowTpl}">${cells.join("")}</div></div>
  </section>`;
}

function points(card, dir, file) {
  const pts = need(card, "points", file);
  if (pts.length < 2 || pts.length > 4) throw new CardError(`${file}：知識點卡要 2–4 點，現在是 ${pts.length} 點`);
  const cols = pts.length === 3 ? 3 : 2;
  const cells = pts.map((p, i) => {
    const where = `${file} 第 ${i + 1} 點`;
    const code = lines(p.code).map((c) => `<div class="p-code" data-fit="x" data-oneline data-name="第 ${i + 1} 點">${sansArrows(md(c))}</div>`).join("");
    return `<div class="point c-${color(p.color, file)}${p.tech ? " has-svg" : ""}" data-fit data-name="第 ${i + 1} 點">
      <div class="p-head" data-fit="x" data-oneline data-name="第 ${i + 1} 點">${p.icon ? `<span class="p-icon">${esc(p.icon)}</span>` : ""}<span>${md(need(p, "heading", where))}</span></div>
      ${p.tech ? `<div class="svgbox p-svg" data-name="第 ${i + 1} 點小圖">${loadSvg(p.tech, dir, where)}</div>` : ""}
      <div class="p-lines">${lines(need(p, "lines", where)).map((l) => `<div>${md(l)}</div>`).join("")}</div>${code}</div>`;
  }).join("");
  return `<section class="canvas">
    <div class="panel full" data-name="重點"><div class="label">${esc(card.points_label || "重點")}</div>
      <div class="points" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))">${cells}</div></div>
  </section>`;
}

// 終端機卡：真實指令輸出 + 逐行編號註解
function terminal(card, dir, file) {
  const out = need(card, "output", file).map((o) => (typeof o === "string" ? { text: o } : o));
  const notes = need(card, "notes", file);
  const marks = new Set(out.filter((o) => o.mark != null).map((o) => String(o.mark)));
  for (const n of notes) {
    if (!marks.has(String(n.mark))) throw new CardError(`${file}：註解 ${n.mark} 在輸出裡找不到對應的 mark`);
  }
  const badge = (m) => `<span class="mk">${esc(m)}</span>`;
  const rows = out.map((o) => `<div class="t-row${o.hl ? " hl" : ""}"><span class="t-gut">${o.mark != null ? badge(o.mark) : ""}</span><span class="t-line" data-fit="x" data-name="終端機輸出">${esc(o.text) || "&nbsp;"}</span></div>`).join("");
  const cols = notes.length > 2 ? 2 : notes.length;
  const noteHtml = notes.map((n) => `<div class="note-item" data-fit data-name="註解 ${esc(n.mark)}">${badge(n.mark)}<div><div class="n-title" data-fit="x" data-oneline data-name="註解 ${esc(n.mark)}">${md(need(n, "title", `${file} 註解 ${n.mark}`))}</div><div class="n-lines">${lines(n.lines).map((l) => `<div>${md(l)}</div>`).join("")}</div></div></div>`).join("");
  return `<section class="canvas term-canvas">
    <div class="terminal" data-fit data-name="終端機">
      <div class="t-bar"><i></i><i></i><i></i></div>
      <div class="t-row t-cmd"><span class="t-gut"></span><span class="t-line" data-fit="x" data-name="指令"><span class="t-prompt">${esc(card.prompt || "$")}</span> ${esc(need(card, "command", file))}</span></div>
      ${rows}
    </div>
    <div class="notes" style="grid-template-columns:repeat(${cols}, minmax(0, 1fr))">${noteHtml}</div>
  </section>`;
}

const BUILDERS = { concept, compare, flow, points, terminal };

export function buildHtml(card, { dir, file }) {
  const build = BUILDERS[card.type];
  if (!build) throw new CardError(`${file}：type 必須是 ${Object.keys(BUILDERS).join("、")}，現在是 "${card.type}"`);
  const main = build(card, dir, file);
  return `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><title>${esc(card.title || "")}</title>
<style>${CSS}</style></head><body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="22" markerHeight="22" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#202024"/></marker>
</defs></svg>
<main class="page type-${card.type}" data-type="${card.type}">${head(card, file)}${main}${bottom(card)}</main>
<script>${CHECKS}</script></body></html>`;
}
