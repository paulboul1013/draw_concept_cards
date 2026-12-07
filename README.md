# 方格紙技術圖解卡（draw-concept-cards）

把技術知識畫成繁體中文的方格紙教學圖卡。每張卡用一個生活類比、一張技術機制圖和一個能實際跑或手算的例子，帶新手讀懂一個概念。可以做單張圖，也可以做一整套由淺到深的系列。

這個 repo 是一個 agent skill（[SKILL.md](SKILL.md)），交給 Claude Code 等 coding agent 使用：agent 寫好卡片內容（JSON）和機制圖（SVG），再用 `scripts/render.mjs` 輸出 1200×1200 的 PNG，並自動檢查版面問題。

![Git 系列九張總覽](examples/series-git/series-overview.png)

<p align="center"><sub>Git 系列：從「提交是什麼」一路講到物件、雜湊、reset 陷阱與 <code>git log --graph</code>，共 9 張</sub></p>

## 範例

<table>
  <tr>
    <td width="50%"><img src="examples/paging/card.png" alt="分頁 Paging 概念卡"></td>
    <td width="50%"><img src="examples/stack-queue/card.png" alt="Stack 與 Queue 比較卡"></td>
  </tr>
  <tr>
    <td align="center"><b>概念卡</b>：分頁 Paging，像旅館櫃台的房號對照表</td>
    <td align="center"><b>比較卡</b>：Stack 與 Queue，同樣的輸入、不同的取出順序</td>
  </tr>
  <tr>
    <td width="50%"><img src="examples/url-flow/card.png" alt="輸入網址後的流程總覽卡"></td>
    <td width="50%"><img src="examples/series-git/08-log-graph.png" alt="讀懂 git log --graph 終端機卡"></td>
  </tr>
  <tr>
    <td align="center"><b>流程總覽卡</b>：輸入網址後，網頁怎麼出現？</td>
    <td align="center"><b>終端機卡</b>：逐行讀懂 <code>git log --graph</code> 的輸出</td>
  </tr>
</table>

## 卡型

| 卡型 | 用途 |
| --- | --- |
| `concept` 概念卡 | 技術名詞＋生活比喻，左邊生活情境、右邊技術機制圖 |
| `compare` 比較卡 | 同樣的輸入與尺度，只改變要比較的動作 |
| `flow` 流程總覽卡 | 2–8 步的編號流程，自動排成一排或來回兩排 |
| `terminal` 終端機卡 | 一條指令的真實輸出，逐行標出每一段的意思 |
| `points` 知識點卡 | 2–4 個並列的短知識點，每點附一張小圖 |

一個概念一張講不完時，就依「直覺 → 機制 → 細節 → 陷阱 → 實戰 → 總覽」做成系列，頁首會自動顯示階段、進度點與頁碼。完整規則見 [SKILL.md](SKILL.md)，欄位說明見 [references/card-spec.md](references/card-spec.md)。

## 使用方式

需要 Node.js 與 Chrome／Chromium（找不到時可用 `CHROME` 環境變數指定路徑），不需要安裝其他套件。

渲染單張卡：

```bash
node scripts/render.mjs examples/paging/card.json
```

傳入資料夾會視為一套系列，依檔名排序並自動填頁碼：

```bash
node scripts/render.mjs examples/series-git/
```

輸出 `*.png` 與 `*-thumb.png` 縮圖，並在終端機列出版面檢查結果（✗ 錯誤、⚠ 警告）。其他選項見 `node scripts/render.mjs --help`。

調整整體風格要改 [templates/card.css](templates/card.css)，改完跑：

```bash
node scripts/selftest.mjs
```

## 目錄結構

```
SKILL.md              給 agent 讀的製作規則
references/           card.json 欄位規格
templates/            版面 CSS 與版面檢查
scripts/              render.mjs（出圖）、layout.mjs、selftest.mjs
examples/             各卡型範例與 Git 系列
tests/                自我測試用的卡片
```
