# 成績單系統整合說明

> 最後更新：2026-09-26。本文件說明把另外三套成績單系統整合進 FIVE 的做法與待確認事項。

## 1. 整合範圍

| 首頁卡片 | 網址 | 來源系統 | 資料來源 |
|---|---|---|---|
| SYSTEM·02 五力指標成績單 | `/report` | FIVE（原封不動） | `src/data/*.json` |
| SYSTEM·03 國中模考成績單 | `/exam/junior-mock` | czpeanut/test-output-sys.（`quizData.js` + `script.js`） | `src/exams/junior-mock/data.json`（由 `allGradeData` 原樣轉出） |
| SYSTEM·04 學築盃學力競賽成績單 | `/exam/xuezhu-cup` | 行政端新版網頁系統（quizData.js + script.js + style.css） | `src/exams/xuezhu-cup/data.json`、`comments.json`（評語矩陣） |
| SYSTEM·05 國小學力檢測成績單 | `/exam/elementary` | czpeanut/Transcript-Export-System（`src/data.ts` + `App.tsx`） | `src/exams/elementary/data.ts`（原檔複製） |
| SYSTEM·06 國小學科能力檢測成績單 | `/exam/elementary-basic` | 三份 Excel 活頁簿（資料區 + 各補習班成績單分頁） | `src/exams/elementary-basic/data.json`（由 Excel 公式自動解析） |

原則：
- FIVE 既有程式（`/report`、`/api/report/*`、`src/components`、`src/lib`、`src/data`、`report_*` 資料表）**完全未修改**，只在首頁 `src/app/page.tsx` 加入三張入口卡片。
- 各系統的計分邏輯、題庫、級距、評語文字逐行移植，**不做任何修正**；有疑慮之處列在第 4 節，由行政端確認後再改。
- 只統一外觀（牛皮紙風格、SVG 校徽與印章、A4 一頁、直接下載 PDF），圖表種類不變：雷達圖仍是雷達圖、表格仍是表格。

## 2. 架構

```
src/exams/
  spec.ts            模組規格：考卷、科目、題數、輸入方式、學生欄位、作答驗證（前後端共用）
  menu.ts            首頁卡片資料（不含題庫，避免首頁載入過大）
  store.ts           前端呼叫 /api/exam/*
  reports.tsx        依模組產生成績單頁面
  ui/                牛皮紙共用元件：分校登入、A4 頁框、圖表（雷達圖沿用 FIVE 的 radarSvg）、PDF 輸出
  junior-mock/       國中模考：data.json、scoring.ts、Report.tsx
  elementary/        國小學力檢測：data.ts、scoring.ts、Report.tsx
  elementary-basic/  國小學科能力檢測（Excel）：data.json、scoring.ts、Report.tsx
  xuezhu-cup/       學築盃學力競賽：data.json、comments.json、scoring.ts、Report.tsx、report.css（成績單完全沿用原系統樣式，不套牛皮紙模板）
src/app/exam/[module]/         名冊（分校登入、切換考卷、新增／編輯／刪除學生、下載全體 PDF）
src/app/exam/[module]/input/   逐科登記作答
src/app/exam/[module]/view/    成績單預覽（畫面即 PDF 來源）＋下載 PDF
src/app/api/exam/students      名冊 API（exam_students）
src/app/api/exam/answers       作答 API（exam_answers，伺服器端驗證題數與選項）
supabase-exam-setup.sql        新資料表建表 SQL
```

- 分校登入：每套新系統各自記住（`localStorage.examBranch_v1_<module>`），不與 FIVE 的 `selectedBranch_v1` 共用。（早期版本曾共用，導致在新系統選過分校後，FIVE 一進去就跳過分校清單，已改掉。）
- 讀取成績的 API（`/api/report/answers`、`/api/exam/answers`）依主鍵排序分頁讀取。Supabase 單次查詢最多回傳 1000 筆，分校成績超過 1000 格時，舊版名冊會少顯示已填的週次（福山校、小港校曾發生；資料本身都有存入）。
- 名冊依「模組 × 考卷（測驗項目／年級）× 分校」分開。
- 操作記錄寫入既有的 `report_activity_log`，action 為 `exam_save_answer`、`exam_add_student`、`exam_remove_student`、`exam_save_answer_client_error`，detail 內含 module／exam。

## 3. 上線步驟

1. 在 Supabase SQL Editor 執行 `supabase-exam-setup.sql`（只新增 `exam_students`、`exam_answers`，不動既有資料表）。
2. `npm run build` 確認通過（先停掉 dev server）。
3. `npx vercel --prod --yes`。

> Vercel 已串接 GitHub：master 合併後自動部署到正式站。`vercel.json` 設定 `claude/**` 分支不建立預覽部署（預覽環境沒有 Supabase 環境變數，建置必定失敗）。

## 4. 待確認事項（整合時照原樣保留，未修改）

見 PR 說明或對話紀錄中的完整清單；確認後修改對應的資料檔即可：
- 國中模考：`src/exams/junior-mock/data.json`
- 國小學力檢測：`src/exams/elementary/data.ts`
- 國小學科能力檢測：`src/exams/elementary-basic/data.json`（年級對應：fileB＝小四、fileC＝小五、fileA＝小六，見 `scoring.ts` 的 `EB_EXAMS`）
- 學築盃學力競賽：`src/exams/xuezhu-cup/data.json`（小五／小六；數學為填答題、英語含翻譯題 0～6 分、間隔 0.5）
- 分校清單：`src/lib/branches.ts`（會同時影響 FIVE 的分校選單）。舊系統的「達陣」經行政端確認即「達學文理」（復興校、德忠校），分校清單原本就有，不需新增。

## 5. 驗證紀錄

- 計分一致性：以原系統程式碼／Excel 公式為基準比對新實作，國中模考 900 組、國小學力檢測 1,800 組、國小學科能力檢測 2,709 組（含 9 組 Excel 自身快取值），全部一致。
- FIVE 回歸：同一批資料下，修改前後的 `/report` 名冊、填分頁、預覽頁與 4 張 PDF 列印頁逐像素相同。
- 端對端：三個新系統皆實測「新增學生 → 鍵盤輸入作答（自動跳格）→ 儲存 → 預覽 → 下載單人 PDF → 下載全體 PDF」，頁數正確、無前端錯誤；API 會擋下缺題、空白、非法選項、非選題得分超出範圍等資料。

## 6. 資料校對紀錄

2026-09-28 以行政端留存的三份答案卷 PDF（114 國二寒訓、115 國三全冊、115 國三寒訓）逐題校對國中模考題庫，**以文件為準**修正：

| 考試 | 位置 | 修正 |
|---|---|---|
| 國三寒假模考 | 社會 第 6 題 | 答案 C → A |
| 國三寒假模考 | 數學 第 23 題 | 知識點補上「全等與相似」（文件為 `M―9.12`，同第 24 題 `M―9;12`） |

其餘答案、知識點、四科級距、數學非選題級距（含 0～2 分無 A++ 的設計）皆與文件一致。

國三全冊模考 社會 第 49 題：文件知識點為 `S―110`（筆誤），經行政端確認為 S―10「臺灣史的變遷」，已修正。

另依行政端決定，國中模考成績單不再列出「本次考卷沒出題的知識點」（原系統顯示為 0%／待加強），評語也不再提及。

### 116國三寒假模考（2026-12-26 新增）

依行政端提供的五科答案卷 PDF 與「116升高中101高頻知識點」對照表建檔（國文 42、英文 43、數學 25、自然 52、社會 54 題），知識點使用新的 101 知識點名稱；既有三次測驗的資料與知識點名稱不變。

- **等級級距為暫用值**（文件未提供）：國文、英文、數學、自然沿用「國三寒假模考」，社會（54 題）沿用題數相同的「國三全冊模考」。正式級距確認後修改 `data.json` 的 `gradeBands`。
- 對照表 E－21 原文「圖表判讀與多重訊整合」漏字，已補為「圖表判讀與多重資訊整合」。
- 自然 52 題的答案與知識點和「國三寒假模考」完全相同，英文有 39 題答案相同，待行政端確認是否沿用舊題。
- 數學非選題沿用原作法：只輸入 0～6 分總分參與等級判定，不計入知識點熟練度。

## 答案卷上傳管線（學築盃）

分校頁面「⬆ 上傳答案卷」→ PDF 存進雲端硬碟「答案卷上傳管線/01_待閱卷」（同名 .meta.json 標記分校／測驗／科目）→
閱卷 Agent 定時批改，結果寫入「02_閱卷結果」→ 分校頁面「匯入成績」透過既有的成績 API 寫入（不新增 Supabase 資料表）。

- 前端：`src/exams/ui/UploadPanel.tsx`、轉換與驗證：`src/exams/pipeline.ts`、設定：`/api/exam/scan-config`
- Vercel 環境變數：`SCAN_UPLOAD_URL`（Apps Script 網頁應用程式網址）、`SCAN_UPLOAD_TOKEN`
- Apps Script 原始碼、一次性設定與 Agent 作業說明：test-output-sys 的 `docs/gas/Code.gs`、`docs/SCAN_UPLOAD_ARCHITECTURE.md`

