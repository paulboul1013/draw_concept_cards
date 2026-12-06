# card.json 規格

所有文字欄位都支援兩種行內標記：`` `code` `` 用等寬字，`**粗體**` 加粗。欄位寫成陣列時，每個元素自成一行。

## 共用欄位

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `type` | 是 | `concept`、`compare`、`flow`、`points` 或 `terminal` |
| `title` | 是 | 標題，單行，放不下會報 `overflow` |
| `highlight` | 否 | 標題中要襯色帶的詞，字串或字串陣列，必須原樣出現在標題裡 |
| `subtitle` | 否 | 副標，單行。概念卡寫「像……」 |
| `section` | 否 | 頁首左上的章節名，系列卡填概念名 |
| `stage` | 否 | 頁首左上的階段標籤，例如「直覺」「機制」「細節」「陷阱」「實戰」「總覽」 |
| `page` | 否 | 頁首右上的頁碼；系列渲染時自動產生 `01 / 05`，並在頁碼旁畫進度點 |
| `body` | 否 | 正文，一至兩句，會自動換行；要指定斷行就寫成陣列 |
| `example` | 否 | 範例列，每行單行不換行，字串或陣列 |
| `example_label` | 否 | 範例標籤文字，預設「範例」 |
| `signature` | 否 | 頁尾署名，只在使用者指定時填 |
| `tech_label` | 否 | 技術欄欄名，預設「技術」 |

## concept

```json
{
  "life": {
    "label": "生活",
    "emoji": "🛎️🔑",
    "lines": ["你：「我住 2 號房」", "櫃台翻對照表"],
    "lookup": { "title": "對照表", "rows": ["1 → 4", { "text": "2 → 7", "highlight": true }] }
  },
  "tech": "tech.svg"
}
```

`life.lookup` 可省略，會貼在生活欄底部。`tech` 是相對於 card.json 的 SVG 路徑，也可以直接寫 `<svg …>` 字串。

## compare

```json
{
  "life": { "items": [
    { "emoji": "🍽️", "name": "疊盤子", "color": "apricot", "line": "最後疊上的先拿走" },
    { "emoji": "🎟️", "name": "排隊買票", "color": "blue", "line": "先來的先買到" }
  ]},
  "rows": [
    { "name": "Stack", "color": "apricot", "tech": "stack.svg" },
    { "name": "Queue", "color": "blue", "tech": "queue.svg" }
  ]
}
```

`items` 與 `rows` 都必須剛好兩項，同一個概念用同一個顏色。

## flow

```json
{
  "steps": [
    { "icon": "🔍", "action": "解析網址", "result": "拆出協定與網域", "color": "blue", "note": "失敗 → 回到 1" }
  ],
  "flow_label": "流程"
}
```

2–8 步。`action` 必須單行；`result` 一行為主；`note` 用虛線膠囊顯示分支或重試條件。

## points

```json
{
  "points": [
    { "icon": "📏", "heading": "頁大小 4 KiB", "color": "blue",
      "lines": ["位址低 12 位元是頁內位移，", "其餘位元是頁號。", "大頁（2 MiB）能減少翻譯次數。"],
      "code": "getconf PAGESIZE → 4096" }
  ],
  "points_label": "重點"
}
```

2–4 點；2 或 4 點排成 2×2，3 點排成一排三格。`heading` 必須單行；`lines` 每個元素一行；`code` 是選填的單行指令（字串或陣列），貼在格子底部。

**每點都要有 `tech`**（小圖的 SVG 路徑），放在小標和說明之間；有圖時說明寫 1–2 行即可。少於一半的點有圖，報告會給 `shallow` 警告。有完整內部機制的點，拆成概念卡更好。

## terminal

```json
{
  "command": "git log --oneline --graph --all --decorate",
  "prompt": "$",
  "output": [
    { "text": "* 689680f (feature) E", "mark": 1 },
    "* 048b53c D",
    { "text": "| * 22d0513 (HEAD -> main) C", "mark": 2, "hl": true }
  ],
  "notes": [
    { "mark": 1, "title": "* 是一個 commit", "lines": ["由上到下，新的在上面。"] },
    { "mark": 2, "title": "括號是指標", "lines": ["HEAD 指著 main，main 指著 C。"] }
  ]
}
```

`output` 要貼**真實的輸出**，空白原樣保留，不換行；太長的雜湊可以截斷並加「…」。`mark` 會在該行左側顯示編號，`hl` 加上底色。每則 `notes` 的 `mark` 都必須在輸出裡找得到。只在主題有可觀察的指令時使用。

## 顏色

`blue`、`mint`、`apricot`、`purple`、`yellow`、`white`。

## 技術圖 SVG

- `<svg>` 必須有 `viewBox`，寬高屬性會被移除，由模板等比縮放到圖框內。
- 先隨便畫一版渲染一次，看報告裡 `svg-scale` 的圖框實際大小，再把 viewBox 改成相同比例。
- 字型、顏色已由模板提供，直接用 class：

| class | 用途 |
| --- | --- |
| `mono` | 等寬字（程式碼、位址、數值運算） |
| `b` | 粗體 |
| `muted`、`faint` | 次要文字、灰字 |
| `sm` | 小標註（字級下限從 26px 降為 22px） |
| `box` | 3px 近黑描邊，搭配 `f-*` 填色 |
| `line` | 3px 近黑線、不填色；加 `thin` 變 2px，加 `dash` 變虛線 |
| `f-blue`、`f-mint`、`f-apricot`、`f-purple`、`f-yellow`、`f-cream`、`f-white`、`f-ink`、`f-none` | 填色 |

- 箭頭：`<line … class="line" marker-end="url(#arrow)"/>`。
- 故意讓線條碰到文字（例如標題底色帶）時，在該元素或外層 `<g>` 加 `data-ok`，檢查就會略過。

## 渲染報告

| 代號 | 等級 | 意思 |
| --- | --- | --- |
| `overflow` | ✗ | HTML 區塊的內容超出框，會被截掉 |
| `page` | ✗ | 內容超出頁面底部 |
| `clip` | ✗ | SVG 文字超出 viewBox，會被裁掉 |
| `text-overlap` | ✗ | SVG 文字互相重疊 |
| `cross` | ✗ | 線條或色塊外框穿過文字 |
| `font` | ✗／⚠ | 實際字級低於下限；比下限小 4px 以上算錯誤 |
| `tight` | ⚠ | 文字左右離框線不到 10px |
| `wrap` | ⚠ | 應該單行的文字被折行 |
| `squeeze` | ⚠ | 中央畫布不到 400px 高，下段太長 |
| `sparse` | ⚠ | 內容太少：正文不到 20 字、概念卡或比較卡沒有範例、技術圖只用了 viewBox 不到一半的面積、知識點格子填不到 55% |
| `orphan` | ⚠ | 多行文字的最後一行只剩一兩個字 |
| `shallow` | ⚠ | 知識點卡少於一半的點有小圖，只有文字和裝飾圖示 |
| `svg-scale` | ℹ | 技術圖框的實際大小與縮放倍數 |

結束碼：0 沒有錯誤；1 有 ✗；2 輸入或環境有問題（JSON 格式、缺欄位、找不到 SVG 或 Chrome）。
