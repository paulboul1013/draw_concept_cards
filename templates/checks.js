// 在 headless Chrome 裡對渲染好的卡片做版面檢查，回傳問題清單。
// 每筆問題：{ level: "error" | "warn", kind, where, msg }
window.__runChecks = async function () {
  await document.fonts.ready;
  const PAGE = 1200;
  const PAD = 10; // 文字與左右框線中心線的最小距離（3px 描邊會吃掉約 1.5px）
  const issues = [];
  const add = (level, kind, where, msg) => issues.push({ level, kind, where, msg });
  const snippet = (el) => (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 24);
  const where = (el) => {
    const host = el.closest("[data-name]");
    const t = snippet(el);
    return (host ? host.dataset.name : "") + (t ? `「${t}」` : "");
  };
  const SMALL = "[data-small], .label, .section, .pageno, .foot, .badge, .num, .note, .lk-title, .sm, .mk";

  // 1. HTML 容器內容超出
  for (const el of document.querySelectorAll("[data-fit]")) {
    // data-fit="x" 只檢查寬度（單行文字的字形上下緣本來就會超出行高）
    const dx = el.scrollWidth - el.clientWidth;
    const dy = el.dataset.fit === "x" ? 0 : el.scrollHeight - el.clientHeight;
    if (dx > 1 || dy > 1) {
      const parts = [];
      if (dx > 1) parts.push(`寬 ${dx}px`);
      if (dy > 1) parts.push(`高 ${dy}px`);
      add("error", "overflow", where(el), `內容超出框（${parts.join("、")}），請刪字、改短或拆頁`);
    }
  }

  // 2. 應該單行的文字被折行
  for (const el of document.querySelectorAll("[data-oneline]")) {
    const lh = parseFloat(getComputedStyle(el).lineHeight);
    const h = el.getBoundingClientRect().height;
    if (lh && h > lh * 1.5) add("warn", "wrap", where(el), `被折成 ${Math.round(h / lh)} 行`);
  }

  // 3. 字級下限：資訊 26px、標籤 22px（SVG 內的字依實際縮放計算）
  const seen = new Set();
  const small = new Map();
  const walker = document.createTreeWalker(document.querySelector(".page"), NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (seen.has(el)) continue;
    seen.add(el);
    let size = parseFloat(getComputedStyle(el).fontSize);
    if (el instanceof SVGGraphicsElement) {
      const m = el.getScreenCTM();
      if (m) size *= Math.hypot(m.a, m.b);
    }
    const min = el.closest(SMALL) ? 22 : 26;
    if (size < min - 0.5) {
      const host = el.closest("[data-name]");
      const key = `${host ? host.dataset.name : ""}|${size.toFixed(1)}|${min}`;
      const g = small.get(key) || { host: host ? host.dataset.name : "頁面", size, min, samples: [] };
      g.samples.push(snippet(el));
      small.set(key, g);
    }
  }
  for (const g of small.values()) {
    const list = g.samples.slice(0, 3).map((t) => `「${t}」`).join("");
    const more = g.samples.length > 3 ? ` 等 ${g.samples.length} 處` : "";
    add(g.size < g.min - 4 ? "error" : "warn", "font", g.host,
      `${list}${more}實際字級 ${g.size.toFixed(1)}px，低於 ${g.min}px（手機縮圖會看不清）`);
  }

  // 4. 技術圖 SVG：文字超出圖框、文字互相重疊、線條或外框穿過文字
  const shrink = (r) => {
    const v = r.height * 0.16;
    return { left: r.left + 2, right: r.right - 2, top: r.top + v, bottom: r.bottom - v };
  };
  const inside = (p, r) => p.x > r.left && p.x < r.right && p.y > r.top && p.y < r.bottom;
  const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

  for (const svg of document.querySelectorAll(".svgbox > svg")) {
    const host = svg.closest("[data-name]");
    const name = host ? host.dataset.name : "技術圖";
    const box = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    if (vb && vb.width) {
      const k = Math.min(box.width / vb.width, box.height / vb.height);
      add("info", "svg-scale", name,
        `圖框實際 ${Math.round(box.width)}×${Math.round(box.height)}px，viewBox ${vb.width}×${vb.height} 縮放為 ${k.toFixed(2)} 倍` +
        (k < 0.98 ? `；想要 1:1，把 viewBox 改成約 ${Math.round(box.width)}×${Math.round(box.height)} 的比例` : ""));
    }
    const texts = [...svg.querySelectorAll("text")].filter((t) => t.textContent.trim() && !t.closest("[data-ok]"));
    const rects = texts.map((t) => shrink(t.getBoundingClientRect()));
    const padded = rects.map((r) => ({ left: r.left - PAD - 2, right: r.right + PAD + 2, top: r.top, bottom: r.bottom }));

    texts.forEach((t, i) => {
      const r = t.getBoundingClientRect();
      if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) {
        add("error", "clip", `${name}「${snippet(t)}」`, "文字超出 SVG 的 viewBox，會被裁掉");
      }
      for (let j = i + 1; j < texts.length; j++) {
        if (overlap(rects[i], rects[j]) > 4) {
          add("error", "text-overlap", name, `「${snippet(t)}」與「${snippet(texts[j])}」重疊`);
        }
      }
    });

    const crossed = new Set();
    const tight = new Set();
    const shapes = svg.querySelectorAll("line, path, polyline, polygon, rect, circle, ellipse");
    for (const shape of shapes) {
      if (shape.closest("[data-ok], defs, marker")) continue;
      const style = getComputedStyle(shape);
      if (style.stroke === "none" && !/^(rect|circle|ellipse)$/.test(shape.tagName)) continue;
      let len;
      try { len = shape.getTotalLength(); } catch { continue; }
      if (!len) continue;
      const m = shape.getScreenCTM();
      if (!m) continue;
      const hit = new Set();
      const near = new Set();
      const steps = Math.min(800, Math.ceil(len / 3));
      for (let s = 0; s <= steps; s++) {
        const q = shape.getPointAtLength((len * s) / steps);
        const p = new DOMPoint(q.x, q.y).matrixTransform(m);
        rects.forEach((r, k) => {
          if (inside(p, r)) hit.add(k);
          else if (inside(p, padded[k])) near.add(k);
        });
      }
      const kind = /^(line|path|polyline)$/.test(shape.tagName) && style.fill === "none" ? "線條" : "外框";
      for (const k of hit) {
        add("error", "cross", name, `${kind}（<${shape.tagName}>）穿過「${snippet(texts[k])}」`);
      }
      for (const k of hit) crossed.add(k);
      // 圓形節點裡的短字（例如 commit 字母）本來就貼近圓周，不算太擠
      if (!/^(circle|ellipse)$/.test(shape.tagName)) for (const k of near) tight.add(k);
    }
    for (const k of tight) {
      if (crossed.has(k)) continue;
      add("warn", "tight", name, `「${snippet(texts[k])}」左右離框線不到 ${PAD}px，看起來會很擠`);
    }
  }

  // 5. 內容太少
  const type = document.querySelector(".page").dataset.type;
  const bodyText = (document.querySelector(".body")?.textContent || "").trim();
  if (bodyText.length < 20) add("warn", "sparse", "正文", `只有 ${bodyText.length} 字，至少寫出「是什麼」和「為什麼」兩句`);
  if ((type === "concept" || type === "compare") && !document.querySelector(".example")) {
    add("warn", "sparse", "範例列", "概念卡與比較卡要有能手算、觀察或執行的範例");
  }
  for (const svg of document.querySelectorAll(".svgbox > svg")) {
    const host = svg.closest("[data-name]");
    const box = svg.getBoundingClientRect();
    const items = [...svg.querySelectorAll("text, rect, circle, ellipse, path, line, polyline, polygon")]
      .filter((el) => !el.closest("defs, marker, [data-ok]"));
    if (!items.length) continue;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const el of items) {
      const q = el.getBoundingClientRect();
      if (!q.width && !q.height) continue;
      l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
    }
    // 分母是 viewBox 等比縮放後實際畫出的範圍，不含 meet 留下的上下或左右空白
    const vb = svg.viewBox.baseVal;
    const k = vb && vb.width ? Math.min(box.width / vb.width, box.height / vb.height) : 1;
    const area = vb && vb.width ? vb.width * k * vb.height * k : box.width * box.height;
    const used = ((r - l) * (b - t)) / area;
    if (used < 0.5) {
      add("warn", "sparse", host ? host.dataset.name : "技術圖",
        `圖只用了圖框 ${Math.round(used * 100)}% 的面積，補上輸入、輸出或對照，或縮小 viewBox`);
    }
  }

  if (type === "points") {
    const all = document.querySelectorAll(".point");
    const withSvg = document.querySelectorAll(".point .svgbox");
    if (withSvg.length < Math.ceil(all.length / 2)) {
      add("warn", "shallow", "知識點",
        `${all.length} 點裡只有 ${withSvg.length} 點有圖；只有文字和圖示學不到內部。每點補一張小圖（tech），或把有機制的點拆成概念卡`);
    }
  }
  for (const pt of document.querySelectorAll(".point")) {
    const inner = pt.clientHeight - 36;
    const used = [...pt.children].reduce((n, c) => n + c.getBoundingClientRect().height, 0);
    if (inner > 0 && used / inner < 0.55) {
      add("warn", "sparse", where(pt.querySelector(".p-head") || pt),
        `格子只填了 ${Math.round((used / inner) * 100)}%，補一行原因、例子或指令`);
    }
  }

  // 6. 孤字：多行文字的最後一行只剩三個字以內
  const ORPHAN = ".body > div, .p-lines > div, .step .result, .step .note, .item .line, .lines > div, .ex-lines > div";
  for (const el of document.querySelectorAll(ORPHAN)) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    const lastTop = Math.max(...rects.map((r) => r.top));
    const firstTop = Math.min(...rects.map((r) => r.top));
    if (lastTop - firstTop < fs * 0.8) continue;
    const last = rects.filter((r) => lastTop - r.top < fs * 0.5);
    const w = Math.max(...last.map((r) => r.right)) - Math.min(...last.map((r) => r.left));
    if (w < fs * 3.3) {
      add("warn", "orphan", where(el), `最後一行只剩約 ${Math.max(1, Math.round(w / fs))} 個字，改寫或手動斷行`);
    }
  }

  // 7. 版面整體
  const canvas = document.querySelector(".canvas");
  if (canvas && canvas.getBoundingClientRect().height < 400) {
    add("warn", "squeeze", "中央畫布", `只剩 ${Math.round(canvas.getBoundingClientRect().height)}px 高，正文或範例太長，考慮拆頁`);
  }
  for (const el of document.querySelectorAll(".page > *")) {
    const r = el.getBoundingClientRect();
    if (r.bottom > PAGE + 1) add("error", "page", where(el), `超出頁面底部 ${Math.round(r.bottom - PAGE)}px`);
  }

  return issues;
};
