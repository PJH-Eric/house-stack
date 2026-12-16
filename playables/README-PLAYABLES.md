# 疊疊高樓 — YouTube Playables 版

這是從原遊戲 `public/` 額外整理出的獨立 Playables 版；原網站版與 GitHub repo 未被修改。保留單人挑戰（無樓層上限）與對電腦輪流（1～3 個電腦）兩種單機模式、五段難度、樓層形狀、風與太空無重力、紀錄與成就。

## 主要修改

- `index.html` 位於 ZIP 根目錄，YouTube Playables SDK script 放在 `<head>` 最前面、任何遊戲程式之前。
- 新增 `js/playables.js` bridge（classic script，緊接 SDK 後載入），集中處理：
  - `firstFrameReady()`：載入畫面可見後呼叫；`loadData()` 會等它完成，確保順序。
  - `gameReady()`：雲端存檔載入完成、主畫面 render 且可互動後呼叫（暫停中會延到 resume）。
  - `loadData()` / `saveData()`：啟動時先 await 載入，之後才允許儲存；連續儲存節流合併、只保留最新資料，`onPause` 時立即 flush。
  - `onPause` / `onResume`：暫停時停止首頁示範與對局動畫迴圈、凍結可暫停計時器（開局、下一回合、結算等）、停止音樂並保存進度；恢復時把吊車相位、回合倒數等牆鐘時刻整體後移暫停時長，不跳幀爆衝。電腦思考等待也會在暫停期間停住。
  - `isAudioEnabled()` / `onAudioEnabledChange`：YouTube 靜音或系統暫停時，音樂與音效都不能輸出（gain 歸零、AudioContext suspend、背景音樂計時器停止）。
  - `getLanguage()`：Playables 語言映射到繁體中文、简体中文或 English；語言不寫入雲端存檔，手動切換只在本次工作階段有效。
- 存檔改為版本化 JSON：`{ "version": 1, "data": { 設定、暱稱、最高紀錄、統計、成就、開局選擇 } }`。解析失敗或格式異常時回到預設值，也相容舊版未包裝的物件格式；載入時會剔除語言欄位。
- 移除 Google Analytics、回遊戲大廳、贊助連結、結果分享與 `navigator.share`、html2canvas、SEO/canonical/OG/JSON-LD、robots/sitemap 與未引用的 cover 圖、icons。
- 移除線上多人全部入口與程式：線上對戰按鈕、大廳、房間、觀戰、邀請連結、聊天室、大廳聊天、延遲徽章、伺服器暫停提示、Socket.IO 與 `env.js` 連線設定；結算「回到房間」改為「回到設定」，紀錄頁移除線上戰績與線上成就，教學移除線上房間說明。移除後單機流程（首頁→設定→對局→結算→再來一局／設定／首頁）完整。
- 移除 Page Visibility API 依賴；遊戲與音訊暫停只由 Playables SDK callback 控制。
- 不使用 `localStorage`、`sessionStorage` 或 IndexedDB。本機直接開啟且不在 Playables 環境時，存檔只保留在記憶體，重新整理後不會保留；語言退回瀏覽器語言。這是為了讓 Playables 審查的靜態掃描不混淆。
- 所有遊戲資源皆為相對路徑；唯一外部 script 是官方 Playables SDK，無 fetch/WebSocket 到外部。

## 本機測試

在這個目錄啟動任一靜態伺服器，例如：

```sh
python3 -m http.server 8000
```

再開啟 `http://127.0.0.1:8000/`。本機模式可遊玩，但進度只存在記憶體。

注意：正式 ZIP 會載入官方 SDK script；若本機沒有網路，SDK 載入失敗時遊戲仍會以 fallback 啟動。

## ZIP 內容

ZIP 根目錄直接包含 `index.html`，以及 `css/`、`js/`、`vendor/three.module.min.js` 與 favicon 檔案；不包含原 repo 的 server、scripts、tests、SEO 檔案或線上模組。

## 已做驗證

- 靜態掃描外部 URL、fetch、WebSocket、瀏覽器持久化儲存、Page Visibility、分享 API、GA/贊助/大廳連結、SEO/OG/JSON-LD 與外部可點連結：只剩官方 SDK URL 與 SVG namespace。
- 非 vendor JavaScript 全數通過 `node --check`。
- 以自寫 ytgame stub 驗證 callback 註冊、`firstFrameReady → loadData → gameReady` 順序、load 前排入的存檔延後送出、節流 `saveData` 只保留最新一份、`onPause` flush、重複 pause 忽略、`onResume` 回報暫停時長、音訊開關與語言讀取。
- 以 store 模組驗證版本化存檔、解析失敗用預設值、舊版未包裝格式相容、語言欄位載入時剔除且不寫入雲端存檔。
- 以 i18n 模組驗證 SDK 語言映射（en-US→en、zh-CN→zh-Hans、zh-TW→zh-Hant、不支援語言退回繁中）。
- 以假 AudioContext 驗證 SDK 靜音/暫停時音效被擋且 context suspend，解除後恢復。
- 以核心規則模組驗證單人疊樓成長與完美連擊得分、完全放空倒塌扣愛心、對電腦輪流與 AI 選步、形狀模式、紀錄與成就解鎖。
- 以本機靜態伺服器確認入口、CSS、主要 JS、three.js 與 favicon 均回 200。
- 上述自動檢查共 57 項全數通過。

## 尚未驗證／後續事項

- 尚未在 YouTube Playables Developer Portal 或官方 Test Suite 驗證。
- 尚未提交 interest form、未上傳 Portal、未發布；IARC 年齡分級與 Portal metadata 待填。
- 尚未在 YouTube Android、iOS、行動版網站與電腦版網站實機測試。
- 本環境的 headless Chrome 因 WebGL domain policy 無法啟動，因此未完成瀏覽器視覺截圖驗證；送審前仍需在官方 Test Suite 與實機確認畫面、效能與音訊。
- 對局畫面（DOM/Three.js）未做自動化 UI 測試，pause/resume 的畫面凍結以程式接線與 stub 檢查為準，實機行為待確認。
- 本包不代表已通過 YouTube 審查。
