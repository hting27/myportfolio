# CLAUDE.md：我的作品與筆記網站

這份文件是給 AI 程式助理看的專案說明。修改或新增任何內容之前，請先完整讀完。

## 1. 專案目的

這是我的個人作品集網站，用來整理課程中完成的程式專案與學習筆記。
- 首頁（index.html）：自我介紹、最近更新，並提供按鈕連到作品頁。
- 作品頁（projects.html）：標題與全站導覽使用 Projects，可依 All／Projects／Games／Tools 切換；Games 與 Tools 可透過 `projects.html#games` 與 `projects.html#tools` 直接開啟。
- 聯絡頁（contact.html）：只呈現 Gmail 的 mailto 連結，不新增電話、履歷下載、表單或其他聯絡方式。全站導覽包含 Home、Projects、Contact。
- 內容頁（works/*.html）：每則作品或筆記的詳細內容。

網站是純靜態 HTML／CSS／JavaScript，不使用任何框架或建置工具，直接開啟 index.html 即可瀏覽。

## 2. 整體風格

- 語言：網站內容一律使用英文（English），使用正確的英文專業用語，語氣自然、簡潔，用第一人稱 "I"。英文名字為 Tai Hsiang Ting。
- 配色：只使用 css/style.css 中 :root 定義的顏色變數，不要另外寫死顏色。
  - 程式專案的強調色：--project（深青綠）
  - 筆記的強調色：--note（墨褐色）
- 字體：標題用 Noto Serif TC，內文用 Noto Sans TC（已在 style.css 設定）。
- 版面：內容靠左對齊，每行不要太長；不要加入動畫特效、漸層或陰影。
- 網站支援深色模式，新增的元素也必須使用顏色變數，深淺色都要看得清楚。

## 3. 檔案結構

```
my-portfolio/
├── CLAUDE.md          本說明文件
├── index.html         首頁（自我介紹）
├── projects.html      作品與筆記列表頁
├── contact.html       僅提供 Gmail 的聯絡頁
├── css/style.css      全站樣式（唯一的 CSS 檔）
├── js/main.js         產生列表、分類切換（一般不需修改）
├── data/works.js      所有作品與筆記的資料（新增內容時要改這裡）
├── works/
│   ├── _template.html 內容頁範本（不要刪除、不要登記到 works.js）
│   └── *.html         各作品／筆記的內容頁
└── images/            截圖與圖片
```

## 4. 命名規則

- 內容頁檔名：全小寫英文，單字用連字號連接，例如 `tool-use-agent.html`、`python-basics-note.html`。
- 圖片檔名：`<內容頁檔名或作品 id>-<編號>.png` 或 `.jpg`，例如 `tool-use-agent-1.png`，放在 images/。
- works.js 中的 `id` 必須和內容頁檔名（不含 .html）完全相同。

## 5. 新增一則作品或筆記的步驟

1. 複製 `works/_template.html`，依命名規則改名。
2. 修改內容頁：
   - `<title>` 和 `<h1>` 換成標題。
   - `<article>` 的 class 依類型設為 `detail detail--project` 或 `detail detail--note`。
   - 類型標籤文字設為 "Project" 或 "Note"。
   - 程式專案的段落固定為：Overview、Tech Stack、How It Works、Screenshots、Reflections。
   - 筆記的段落固定為：Key Points、Examples、My Takeaways、References。
   - 沒有截圖時保留 `.shot--empty` 的提示區塊；有截圖時換成 `<img>`，並寫好 alt 說明。
3. 在 `data/works.js` 的 WORKS 陣列**最前面**新增一筆資料，欄位如下：
   ```js
   {
     id: "檔名不含.html",
     type: "project",          // 程式專案用 "project"，筆記用 "note"
     title: "標題",
     summary: "One or two sentences, about 25 words or fewer",
     tags: ["技術或主題", "最多四個"],
     date: "2026-11-09",       // 格式固定為 YYYY-MM-DD
     link: "works/檔名.html"
   }
   ```
   選填欄位：`award: "獎項名稱"` 會在列表顯示獎盃圖示與獎項；`pinned: true` 會讓該則固定顯示在列表最上方（目前釘選 LINEBYE）。
   日期顯示：`date` 僅供排序，列表預設不顯示日期。只有 LINEBYE 設定 `showDate: true` 並保留內容頁的日期；其他作品、筆記與遊戲不顯示日期。新增內容頁時，`.detail__meta` 只填標籤，不加入日期。
   暫時隱藏：設定 `hidden: true`，作品不會出現在首頁或任何篩選列表，但保留資料與內容頁。目前 Notes 分類暫時隱藏，既有筆記已設為隱藏；新增筆記也請設定 `hidden: true`，除非使用者要求恢復顯示。
4. 不需要修改 index.html 或 projects.html，列表會自動更新。

### 新增已部署的遊戲或工具

- 在 `data/works.js` 新增項目，遊戲使用 `type: "game"`，實用工具使用 `type: "tool"`（例如 League of Legends Team Builder）；`link` 填入完整 HTTPS 網址，不需另外建立作品內容頁。
- 設定 `external: true`，連結會以新分頁開啟。`title`、`summary`、`tags` 使用英文，只描述已確認的功能。
- `date` 記錄加入作品集的日期；`image` 填入 `images/<id>-1.jpg` 等實際截圖路徑，`imageAlt` 填入英文畫面說明。
- 沿用現有的 `award`、`pinned` 與 `hidden` 規則。有 `image` 的項目會自動套用共用預覽排版。確認 All、Projects、Games、Tools 篩選與首頁列表皆正常。
- 工具清單保留 Tool 類型標籤，不論有無預覽圖均使用 `var(--project)` 的顏色與相同類型欄位；首頁與手機版將標籤排在標題上方。
- 若工具有本站內容頁，內容頁的 `.detail__type` 應填 Tool，與 `data/works.js` 的 `type: "tool"` 一致；沿用 `.detail--project` 的共用強調色樣式，返回連結指向 `../projects.html#tools`。
- 若修改共用 CSS、JS 或作品資料，請同步更新各頁面引用檔案的 `?v=` 版本，避免舊快取造成內容或版面未更新。

## 6. AI 修改時必須遵守的規則

- 只能修改與這次需求有關的檔案，不要順便重寫其他頁面。
- 不要新增其他 CSS 或 JS 檔；需要新樣式時加在 style.css 最後面，並寫註解說明用途。
- 不要引入外部框架（React、Bootstrap 等）。
- 不要捏造我沒有提供的內容（例如沒做過的專案、假的成績或數據）；資訊不足時先問我。
- 每個頁面都要保留共用的頁首導覽列與頁尾，內容頁的 CSS、JS 路徑要用 `../`。
- 作品內容頁的 Back to Projects 保持底線與返回連結；類型標籤另起一行並沿用 `.detail__type` 的較大字級。社團成果條列以動詞開頭，不加 I。
- Colab／Gradio 專案只能內嵌已確認有效的公開示範網址；暫時網址失效時顯示離線說明與原始筆記本連結，不把失效畫面或靜態圖片當作可操作介面。
- 手寫數字專案已改成純前端推論，使用 `models/handwritten-digits/` 的原始 float32 權重與 `js/main.js` 的 Dense 計算。不可擅自重訓、量化或換成別人的模型；更新模型後需驗證匯出權重、JavaScript 與 NumPy 推論的一致性及實際測試集正確率。匯出工具為 `scripts/export-digit-model.py`。
- 發票對獎工具為 Tools 的本地內容頁 `works/taiwan-invoice-checker.html`，原作使用 Python／Tkinter／Requests／BeautifulSoup，網頁版以既有 `js/main.js` 純前端改寫。`data/invoice-draw.json` 為有日期與期別的官方靜態快照，不宣稱即時或自動更新；維護時執行 `python scripts/update-invoice-draw.py` 抓取官方資料並審核差異後發布。網頁可手動輸入其他期別，必須清楚標示為未核實的手動資料。對獎僅限一般號碼獎，以最高獎計一次，保留前置零；驗證所有獎階、特別獎／特獎僅全碼比對、重複紀錄與期別切換。
- YouBike 空車預測為 Tools 的本地內容頁 `works/youbike-availability-forecast.html`，原作為 Python 專案（collect.py 收集臺北市 YouBike 2.0 開放資料、scikit-learn HistGradientBoosting 與 PyTorch LSTM、Flask 網頁）。網頁版只用 HistGradientBoosting（借車與還車，10／20／30 分鐘），模型由 `scripts/export-youbike-model.py` 從原專案的 `models/model.joblib` 無損匯出成 `data/youbike-model.json`，推論與特徵計算在 `js/main.js`。不可擅自重訓、四捨五入或換模型；更新模型後需驗證 JavaScript 與 scikit-learn 的預測一致、特徵與原專案 features.py 一致。即時資料由瀏覽器直接讀取臺北市 API 與 Open-Meteo；近 60 分鐘變化量只來自該瀏覽器存在 localStorage 的讀數，不足時以缺值處理並在頁面說明。回測數字取自原專案 reports/backtest.json，網頁不宣稱使用 LSTM。
- 修改自我介紹時，只改 index.html 中 `id="about"` 區塊和頁首的名字。
- 完成後，用一兩句話告訴我改了哪些檔案。
