# sun-compass 專案規則

此為獨立的 GitHub Pages 純靜態 Web App（`https://peterkuo.github.io/sun-compass/`）。先讀相鄰 `../webapp-kit/AGENTS.md` 及其共用章節，再依序閱讀 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md` 與 `docs/RIGHTS.md`。

- **產品定位**：黃銅指南針擬物美學的「看房採光羅盤」（W2-A #22），結合 `DeviceOrientation` 方向感測與純前端 NOAA/Meeus 天文太陽方位角／高度角公式，投影春／秋分、夏至、冬至日照軌跡、進光時段與西曬評估。
- **工程護欄**：必附手動拖曳黃銅羅盤微調朝向與 `−5° / +5°` 按鍵、經緯度快速選擇（台北／台中／高雄／手動輸入），防室內鋼筋磁干擾，100% 離線零上傳。
- **離線與檔案分工**：`solar.js` 零 DOM 依賴供瀏覽器與 Node 單元測試共用；`site.js` 負責 SW 更新、GoatCounter 與 R042 `moreApps` 連結（避免破壞 `offline.html` 僅放行 `#feedback` 的離線白名單）；`version.js` 固定維持 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta by TaiOne`。
- **驗收指令**：`node tools/prepare-preview.mjs`、`node --test tools/verify.mjs`、以及共用庫 `node tools/stability-lint.mjs sun-compass` 與 `node tools/stability-smoke.mjs sun-compass`。
