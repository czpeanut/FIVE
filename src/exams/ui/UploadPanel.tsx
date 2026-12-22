"use client";

import { useCallback, useEffect, useState } from "react";
import type { ModuleSpec } from "../spec";
import { saveStudent, saveAnswers, type AnswerMap } from "../store";
import { STATUS_LABEL, MAX_UPLOAD_BYTES, convertResults, summarize, type ScanUpload, type UploadSummary } from "../pipeline";
import { C, SERIF } from "./theme";

// 分校頁面：上傳掃描答案卷到雲端硬碟（交由閱卷 Agent 批改）＋查看批改進度＋匯入成績。
// 上傳時一併標記 分校／測驗／科目（存在雲端硬碟的 .meta.json），Agent 依此知道是哪一校、哪一科的考卷。

interface ScanConfig { configured: boolean; url?: string; token?: string }

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ""));
    r.onerror = () => reject(new Error("讀取檔案失敗"));
    r.readAsDataURL(file);
  });
}

// Apps Script：POST 用 text/plain 避免 CORS 預檢；回應一律 { ok, ... }
async function gasPost<T>(cfg: ScanConfig, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(cfg.url!, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...body, token: cfg.token }) });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!data.ok) throw new Error(data.error ?? "上傳服務錯誤");
  return data as T;
}
async function gasList(cfg: ScanConfig, q: Record<string, string>): Promise<ScanUpload[]> {
  const res = await fetch(`${cfg.url}?${new URLSearchParams({ action: "list", token: cfg.token!, ...q })}`, { cache: "no-store" });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!data.ok) throw new Error(data.error ?? "讀取上傳紀錄失敗");
  return data.uploads ?? [];
}

const fmtTime = (iso?: string) => iso ? new Date(iso).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "";
const fmtSize = (n: number) => n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export function UploadPanel({ spec, exam, branch, answers, rosterNames, onImported }: {
  spec: ModuleSpec; exam: string; branch: string; answers: AnswerMap; rosterNames: string[]; onImported: () => void;
}) {
  const subjects = spec.subjects(exam);
  const [cfg, setCfg] = useState<ScanConfig | null>(null);
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState(subjects[0]?.key ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [uploads, setUploads] = useState<ScanUpload[]>([]);
  const [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/exam/scan-config", { cache: "no-store" }).then(r => r.json()).then(setCfg).catch(() => setCfg({ configured: false }));
  }, []);

  const load = useCallback(async () => {
    if (!cfg?.configured) return;
    try { setUploads(await gasList(cfg, { module: spec.id, exam, branch })); setListError(null); }
    catch (e) { setListError(e instanceof Error ? e.message : "讀取失敗"); }
  }, [cfg, spec.id, exam, branch]);
  useEffect(() => { if (open) load(); }, [open, load]);

  // 有待批改／批改中的答案卷時，每 2 分鐘自動更新進度
  const waiting = uploads.some(u => u.status === "pending" || u.status === "processing");
  useEffect(() => {
    if (!open || !waiting) return;
    const t = setInterval(load, 120_000);
    return () => clearInterval(t);
  }, [open, waiting, load]);

  async function upload() {
    if (!cfg?.configured || !subject || files.length === 0 || busy) return;
    const tooBig = files.find(f => f.size > MAX_UPLOAD_BYTES);
    if (tooBig) { setMsg({ text: `「${tooBig.name}」超過 30 MB，請降低掃描解析度或分成兩份上傳`, error: true }); return; }
    const notPdf = files.find(f => !/\.pdf$/i.test(f.name));
    if (notPdf) { setMsg({ text: `「${notPdf.name}」不是 PDF 檔`, error: true }); return; }
    setMsg(null);
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setBusy(`上傳中 ${i + 1}/${files.length}：${f.name}`);
        await gasPost(cfg, {
          action: "upload", module: spec.id, exam, branch, subject, fileName: f.name,
          fileBase64: await fileToBase64(f), rosterNames,
        });
      }
      setMsg({ text: `已上傳 ${files.length} 份到雲端硬碟，等待閱卷系統批改（批改完成後這裡會出現「匯入成績」）` });
      setFiles([]);
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "上傳失敗", error: true });
    } finally {
      setBusy(null); load();
    }
  }

  async function importUpload(u: ScanUpload, summary: UploadSummary) {
    const { rows, problems } = convertResults(spec.id, exam, u.subject, u.results);
    if (rows.length === 0) { setMsg({ text: "沒有可匯入的學生", error: true }); return; }
    const overwrite = rows.filter(r => answers[r.student]?.[u.subject]).length;
    const review = summary.students.filter(s => s.needsReview).length;
    const lines = [`匯入 ${rows.length} 位學生的「${u.subject}」作答？`];
    if (overwrite) lines.push(`其中 ${overwrite} 位已有${u.subject}成績，會被讀卡結果覆蓋。`);
    const checks = summary.students.filter(s => s.notes.length > 0 || s.lowConfidence.length > 0).length;
    if (checks) lines.push(`有 ${checks} 位有待確認事項（列在上傳紀錄中），匯入後請到填答頁確認。`);
    else if (review) lines.push(`有 ${review} 位標記為需人工複核，匯入後請到填答頁確認。`);
    if (!confirm(lines.join("\n"))) return;
    setMsg(null);
    try {
      const roster = new Set(rosterNames);
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        setBusy(`匯入中 ${i + 1}/${rows.length}：${r.student}`);
        // 新學生建立名冊，就讀學校預設填分校完整名稱；已在名冊的學生不改動其資料
        if (!roster.has(r.student)) await saveStudent(spec.id, exam, branch, r.student, { school: branch });
        await saveAnswers(spec.id, exam, branch, r.student, u.subject, r.answers, r.extra);
      }
      await gasPost(cfg!, { action: "markImported", base: u.base, imported: rows.length, problems }).catch(() => undefined);
      setMsg({ text: `已匯入 ${rows.length} 位學生${problems.length ? `；${problems.length} 份未匯入（見下方說明）` : ""}` });
      onImported();
    } catch (e) {
      setMsg({ text: `${e instanceof Error ? e.message : "匯入失敗"}（已匯入的學生不受影響，可再按一次匯入）`, error: true });
    } finally { setBusy(null); load(); }
  }

  const btn = (primary: boolean) => ({ padding: "5px 14px", border: `1.5px solid ${C.ink}`, background: primary ? C.ink : "transparent", color: primary ? C.paper : C.ink, fontFamily: SERIF, fontSize: 12, fontWeight: 600, cursor: "pointer" } as const);
  const statusColor: Record<string, string> = { pending: C.inkSoft, processing: "#8a5a00", graded: C.accent, imported: "#2f5d3a", failed: C.accent };
  const label = (t: string) => <div className="mono" style={{ fontSize: 9, letterSpacing: ".2em", color: C.muted, marginBottom: 4 }}>{t}</div>;

  return (
    <div style={{ borderBottom: `1px solid ${C.rule}` }}>
      <div style={{ padding: "10px 44px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <button onClick={() => setOpen(o => !o)} className="serif" style={{ ...btn(!open), padding: "6px 18px", fontSize: 13 }}>
          {open ? "收合答案卷上傳" : "⬆ 上傳答案卷"}
        </button>
        <span className="mono" style={{ fontSize: 10, color: C.muted, letterSpacing: ".06em" }}>掃描 PDF 上傳到雲端硬碟，由閱卷系統批改後在這裡匯入成績</span>
      </div>

      {open && (
        <div style={{ padding: "4px 44px 18px" }}>
          {cfg && !cfg.configured && (
            <div className="mono" style={{ fontSize: 11, color: C.accent, padding: "8px 0" }}>⚠ 上傳服務尚未設定（需在 Vercel 設定 SCAN_UPLOAD_URL 與 SCAN_UPLOAD_TOKEN）</div>
          )}
          {cfg?.configured && (
            <>
              <div style={{ background: C.paperLight, border: `1px solid ${C.rule}`, padding: "14px 16px", display: "flex", alignItems: "flex-end", gap: 14, flexWrap: "wrap" }}>
                <div>{label("上傳分校")}<div className="serif" style={{ fontSize: 14, fontWeight: 700, color: C.ink, padding: "3px 0" }}>{branch}</div></div>
                <div>{label(spec.examLabel)}<div className="serif" style={{ fontSize: 14, color: C.ink, padding: "3px 0" }}>{spec.exams.find(e => e.key === exam)?.name}</div></div>
                <label>
                  {label("科目")}
                  <select value={subject} onChange={e => setSubject(e.target.value)} style={{ fontFamily: SERIF, fontSize: 14, padding: "3px 6px", background: "transparent", border: `1.5px solid ${C.ink}`, color: C.ink }}>
                    {subjects.map(s => <option key={s.key} value={s.key}>{s.name}</option>)}
                  </select>
                </label>
                <label style={{ flex: 1, minWidth: 220 }}>
                  {label("掃描檔（PDF，可多選）")}
                  <input type="file" accept="application/pdf,.pdf" multiple onChange={e => setFiles(Array.from(e.target.files ?? []))} style={{ fontSize: 12, maxWidth: "100%" }} />
                </label>
                <button onClick={upload} disabled={!files.length || !!busy} style={{ ...btn(true), opacity: !files.length || busy ? 0.5 : 1, cursor: !files.length || busy ? "not-allowed" : "pointer" }}>上傳</button>
              </div>
              <div className="mono" style={{ fontSize: 10, color: C.muted, marginTop: 6, lineHeight: 1.7 }}>
                一個科目一份 PDF（全班依序掃描即可）；英語每位學生 2 頁，請維持頁序。建議 200～300 DPI 灰階或彩色掃描，單檔 30 MB 以內。
              </div>
            </>
          )}
          {busy && <div className="mono" style={{ fontSize: 11, color: C.inkSoft, marginTop: 8 }}>{busy}</div>}
          {msg && <div className="mono" style={{ fontSize: 11, color: msg.error ? C.accent : C.inkSoft, marginTop: 8 }}>{msg.error ? "⚠ " : "✓ "}{msg.text}</div>}

          {cfg?.configured && (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <span className="mono" style={{ fontSize: 9, letterSpacing: ".2em", color: C.muted }}>本分校上傳紀錄</span>
                <button onClick={load} style={{ background: "transparent", border: "none", color: C.muted, fontSize: 10, cursor: "pointer", textDecoration: "underline" }}>重新整理</button>
              </div>
              {listError && <div className="mono" style={{ fontSize: 11, color: C.accent }}>⚠ {listError}</div>}
              {!listError && uploads.length === 0 && <div className="serif" style={{ fontSize: 13, color: C.muted }}>尚未上傳任何答案卷</div>}
              {uploads.map(u => {
                const summary = u.results ? summarize(convertResults(spec.id, exam, u.subject, u.results)) : null;
                const review = summary?.students.filter(s => s.needsReview) ?? [];
                const checks = summary?.students.filter(s => s.notes.length > 0 || s.lowConfidence.length > 0) ?? [];
                return (
                  <div key={u.base} style={{ borderTop: `1px solid ${C.ruleLight}`, padding: "9px 0", display: "grid", gridTemplateColumns: "88px 52px 1fr auto", gap: 10, alignItems: "start" }}>
                    <span className="mono" style={{ fontSize: 10, color: C.muted, paddingTop: 2 }}>{fmtTime(u.uploadedAt)}</span>
                    <span className="serif" style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>{u.subject}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="serif" style={{ fontSize: 12, color: C.inkSoft, wordBreak: "break-all" }}>{u.originalFilename} <span className="mono" style={{ fontSize: 9, color: C.muted }}>{fmtSize(u.fileSize)}</span></div>
                      <div className="mono" style={{ fontSize: 10, marginTop: 3, color: statusColor[u.status] }}>
                        ● {STATUS_LABEL[u.status]}
                        {summary && <span style={{ color: C.inkSoft }}>　{summary.students.length} 位學生{review.length ? `・${review.length} 位需複核` : ""}</span>}
                        {u.status === "imported" && u.imported?.importedAt && <span style={{ color: C.muted }}>　{fmtTime(u.imported.importedAt)}</span>}
                      </div>
                      {checks.length > 0 && (
                        <div style={{ marginTop: 6, padding: "8px 10px", background: C.paperLight, borderLeft: `3px solid ${C.accent}` }}>
                          <div className="serif" style={{ fontSize: 12, fontWeight: 700, color: C.accent, marginBottom: 4 }}>待確認（{checks.length} 位）：請對照紙本確認，需要修改的匯入後到填答頁更正</div>
                          {checks.map(s => (
                            <div key={s.name} className="serif" style={{ fontSize: 12, color: C.ink, lineHeight: 1.6 }}>
                              <b>{s.name}</b>
                              {s.lowConfidence.length > 0 && <span style={{ color: C.inkSoft }}>　字跡不清：第 {s.lowConfidence.join("、")} 題</span>}
                              {s.notes.map((n, i) => <div key={i} style={{ paddingLeft: 12, color: C.inkSoft }}>・{n}</div>)}
                            </div>
                          ))}
                        </div>
                      )}
                      {review.length > checks.length && <div className="mono" style={{ fontSize: 9, color: C.muted, marginTop: 4 }}>{u.subject === "英語" ? "英語翻譯分為閱卷建議分，" : ""}其餘 {review.length - checks.length} 位已標記複核，匯入後可在填答頁修改</div>}
                      {summary?.problems.map((p, i) => <div key={i} className="mono" style={{ fontSize: 9, color: C.accent, marginTop: 2 }}>⚠ {p}</div>)}
                      {u.error && <div className="mono" style={{ fontSize: 9, color: C.accent, marginTop: 2 }}>⚠ {u.error}</div>}
                    </div>
                    <div>
                      {summary && summary.students.length > 0 && (
                        <button onClick={() => importUpload(u, summary)} disabled={!!busy} style={btn(u.status === "graded")}>{u.status === "imported" ? "重新匯入" : "匯入成績"}</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
