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
- `v002`（2026-12-26）依 `docs/REVIEW.md` 完成 Top 3 與關鍵 Bug 修繕：
  1. **手機首屏與感測動線重排（R100）**：手機直立（`<820px`）依序呈現 `#westBanner` 西曬結論 → `.instrument-col` 黃銅羅盤（限寬 `284px`）→ `.quick-actions`（`#sensorBtn` 與 `#shareBtn` 落於首屏拇指區）→ `.schedule-card`（內嵌對齊 `05:00–19:00` 軸之 `.time-control`）→ `.location-card`；刪除重複 `.steel-note`，非自訂模式隱藏 `#coordReadout`；桌機雙欄採 CSS Grid 平衡左右高度。
  2. **關鍵邏輯 Bug 修補**：
     - `#sunCoords` 不再寫死春分，改依目前時刻優先挑選射入窗內或在地平線以上的季節並明確標註季節名稱。
     - `handleOrientation` 修正非 `absolute` 相對陀螺儀死分支，遇到非真北事件時安全停止並顯示 18 語系 `sensorRelativeUnsupported` 提示引導手動拖曳。
     - `state.horizon > 0` 時於 `#compassDial`（`#horizonOverlay`）繪製遮擋仰角虛線警戒環與陰影帶，並於 `#spreadBadge` 顯示遮擋角標記（18 語系 `horizonShort`）。
     - 手動拖曳、八方位點選、切換城市或調整張角／遮擋角時以 `history.replaceState` 清除過時 `#` 分享參數，避免重整還原舊連結。
     - 時間軸 `.timeline-west-zone` 改依各季真實 `westIntervals` 繪製，不再於面東或冬至鋪滿 13:00–19:00 紅斜紋；台灣預設磁偏角調為 `-4.5°`。
  3. **八方位熱區與人話分享＋R098 Toast**：SVG `#cardinalLabels` 升級為 `.cardinal-hit` 可點擊吸附 8 方位（不影響拖曳）；`#shareBtn` 產出含方位、城市、夏／冬至日照與西曬時段之人話摘要並於桌機連同網址複製；`#toast` 改為 `popover="manual"` Top Layer。
  4. **驗收結果**：`node tools/prepare-preview.mjs`（編版 `v002` 並重建 `offline.html`）、`node --test tools/verify.mjs`（21/21 PASS）、`stability-lint.mjs sun-compass`（0 error, 0 warn）、`stability-smoke.mjs sun-compass`（5/5 gates PASS）。
