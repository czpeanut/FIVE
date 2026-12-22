// 答案卷上傳管線（前端用，不含 React）。不使用 Supabase 新資料表，檔案與批改結果都放在雲端硬碟：
// 分校頁面上傳 PDF → Google Apps Script 存進雲端硬碟「01_待閱卷」（同名 .meta.json 標記分校／測驗／科目）→
// 閱卷 Agent 批改後把結果寫進「02_閱卷結果」→ 分校頁面讀回結果，確認後透過既有的成績 API 匯入。
// Agent 只回傳每位學生的作答，分數一律由本系統重新計算。Apps Script 原始碼：test-output-sys/docs/gas/Code.gs
import { getModule, validateAnswers, type Answers, type Extra } from "./spec";

export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024; // Apps Script 單次請求上限約 50 MB（Base64 後 ×1.33）

export type UploadStatus = "pending" | "processing" | "graded" | "imported" | "failed";
export const STATUS_LABEL: Record<UploadStatus, string> = {
  pending: "待批改", processing: "批改中", graded: "已批改・待匯入", imported: "已匯入", failed: "批改失敗",
};

// Apps Script list 回傳的每筆上傳
export interface ScanUpload {
  base: string; subject: string; originalFilename: string; fileSize: number; uploadedAt: string; hasPdf: boolean;
  status: UploadStatus; claim?: { worker?: string; claimedAt?: string } | null; error?: string;
  results?: unknown; gradedAt?: string; imported?: { importedAt?: string; imported?: number } | null;
}

export interface UploadSummaryStudent { name: string; needsReview: boolean; lowConfidence: number[]; notes: string[]; blanks: number }
export interface UploadSummary { students: UploadSummaryStudent[]; problems: string[] }

// 一位學生一科的匯入資料
// notes：閱卷時請分校確認的事項（姓名是推測的、與老師手寫分數不同…），顯示在分校頁面「待確認」區
export interface ImportRow { student: string; answers: Answers; extra: Extra; needsReview: boolean; lowConfidence: number[]; notes: string[] }

interface GraderRecord {
  student_name?: unknown; non_choice_score?: unknown; needs_review?: unknown; low_confidence_questions?: unknown; review_notes?: unknown;
  per_question?: { id?: unknown; student?: unknown }[]; answers?: unknown[];
}

// 把 grader 的 results.json（陣列）轉成可匯入的作答；不合格的學生列進 problems，不中斷整批
export function convertResults(moduleId: string, exam: string, subject: string, results: unknown): { rows: ImportRow[]; problems: string[] } {
  const spec = getModule(moduleId);
  const input = spec?.input(exam, subject);
  if (!spec || !input) return { rows: [], problems: ["測驗或科目不存在"] };
  if (!Array.isArray(results)) return { rows: [], problems: ["批改結果格式錯誤：需為陣列"] };

  const rows: ImportRow[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  results.forEach((raw, idx) => {
    const r = (raw ?? {}) as GraderRecord;
    const label = `第 ${idx + 1} 份`;
    const name = typeof r.student_name === "string" ? r.student_name.trim() : "";
    if (!name || name === "未辨識") { problems.push(`${label}：姓名無法辨識，未匯入（請人工登記）`); return; }
    if (seen.has(name)) { problems.push(`${label}：「${name}」重複出現，只匯入第一份`); return; }

    // 作答：優先用 per_question（依題號排序），否則用 answers 陣列
    let list: unknown[];
    if (Array.isArray(r.per_question) && r.per_question.length) {
      list = [...r.per_question].sort((a, b) => Number(a.id) - Number(b.id)).map(q => q.student);
    } else if (Array.isArray(r.answers)) list = r.answers;
    else { problems.push(`${label}「${name}」：沒有作答資料`); return; }

    if (input.kind === "bool") { problems.push(`${label}「${name}」：此科不支援讀卡匯入`); return; }
    const answers = list.map(a => {
      const v = typeof a === "string" ? a.trim() : a == null ? "" : String(a).trim();
      return input.kind === "letter" ? v.toUpperCase() : v;
    });
    const extra: Extra = {};
    if (input.nonChoice) {
      const nc = Number(r.non_choice_score);
      extra.nonChoice = Number.isFinite(nc) ? nc : NaN;
    }
    const bad = validateAnswers(input, answers, extra);
    if (bad) { problems.push(`${label}「${name}」：${bad}，未匯入`); return; }

    seen.add(name);
    const notes = Array.isArray(r.review_notes) ? r.review_notes.map(n => String(n ?? "").trim()).filter(Boolean) : [];
    rows.push({
      student: name, answers, extra, notes,
      needsReview: r.needs_review === true || notes.length > 0,
      lowConfidence: Array.isArray(r.low_confidence_questions) ? r.low_confidence_questions.map(Number).filter(Number.isFinite) : [],
    });
  });
  return { rows, problems };
}

export function summarize(converted: { rows: ImportRow[]; problems: string[] }): UploadSummary {
  return {
    students: converted.rows.map(r => ({
      name: r.student, needsReview: r.needsReview, lowConfidence: r.lowConfidence, notes: r.notes,
      blanks: (r.answers as string[]).filter(a => a === "").length,
    })),
    problems: converted.problems,
  };
}
