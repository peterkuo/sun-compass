# sun-compass 接手紀錄

## 目標與使用情境
- 黃銅指南針擬物美學的「看房採光羅盤」（W2-A #22），面向看房族與租屋族，站立面對窗戶即可直觀投影春／秋分、夏至、冬至日照軌跡、直射進光時段與西曬時間。
- 偏行動裝置手持（支援 iOS/Android `DeviceOrientation`），同時完整支援桌面滑鼠拖曳黃銅盤面與鍵盤微調（`ArrowLeft`/`ArrowRight`/`Home`/`?`/`Ctrl+S`）。

## 使用者已確認的偏好、專案例外及原因
- 本次為 `v001 · Beta` 首發一次性完整授權：設計規格拍板、實作、驗收、`offline.html`、獨立 Git 倉、`gh` 公開倉（`peterkuo/sun-compass`）、GitHub Pages 啟用與投遞箱同步。
- R053 分享二分：本工具屬「帶參數／成果型」，故分享按鈕置於主操作區，分享 `#heading=...&city=...&lat=...&lng=...&spread=...` 片段（不送伺服器）。
- R042 `moreApps` 連結：因 `verify.mjs` 與 `history.mjs` 僅放行 `https://peterkuo.github.io/webApps/feedback/` 為離線 HTML 外部連結，故由 `site.js` 於線上／安裝版「？」頁尾注入 `#moreApps` 連結，`offline.html` 維持純淨零外連。
- `version.js` 維持嚴格格式 `const RELEASE = 'v001';`，頁首以純文字呈現 `v001 · Beta by TaiOne`。

## 檔案分工、資料保存、版本與快取機制
- `index.html` / `style.css`：暖色製圖紙背景與拉絲黃銅錶圈 SVG、R034 分段說明、`--top-gap` 安全間距、等寬 `tabular-nums`。
- `solar.js`：純 JS NOAA/Meeus 太陽方位角／高度角演算法（含高雄夏至正午過天頂北側 `atan2` 象限處理、大氣折射修正、進光與西曬區間聚合），零 DOM 依賴。
- `app.js`：互動黃銅羅盤拖曳（pointer capture）、感測器平滑濾波（iOS `requestPermission` + `webkitCompassHeading` + Android `deviceorientationabsolute`）、經緯度預設／手動輸入、時間滑桿、18 語系切換、分享、`localStorage`（`sun-compass.state` / `sun-compass.language`，`schemaVersion: 1`，全包 `try/catch`）。
- `locales.js` / `tools/directory-names.json`：完整 18 語系介面與公開目錄名稱。
- `sw.js` / `site.js` / `download.js` / `versions.js` / `offline.html`：沿用 `webapp-kit` 瀏覽器／主畫面版快取隔離、手動更新、GoatCounter `/sun-compass/`、歷史版本與單檔離線下載。

## 本機預覽、測試、建置及發布指令
```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```
共用庫驗收：
```sh
node ../webapp-kit/tools/stability-lint.mjs sun-compass
node ../webapp-kit/tools/stability-smoke.mjs sun-compass
```

## 狀態與待填
- 待完成本輪驗收、`git` 提交、節流建倉、`Pages` 部署與 `directory-queue` 投遞後更新下方結果。
