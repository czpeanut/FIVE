"use client";

import { useLayoutEffect, useRef } from "react";
import "./report.css";
import { analyzeXuezhuCup, xcSubjectData, XcCategory } from "./scoring";
import type { ReportPageProps } from "../reports";

// 學築盃學力競賽成績單：完全沿用行政端提供的新版成績單（index.html + style.css + script.js 的版面、配色、Logo），
// 不套用其他系統的牛皮紙模板。每科一頁 A4（794×1123），數值採原檔列印（@media print）版本。
// SVG 內的文字樣式改寫成屬性（html2canvas 轉 PDF 時，外部 CSS 不會套用到 SVG 內部）。

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const SANS = "-apple-system,'Segoe UI','Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif";

// 原 renderRadarChartSVG（領域少於 3 個時不畫）
function radarSvg(categories: XcCategory[]): string {
  const n = categories.length;
  if (n < 3) return "";
  const cx = 190, cy = 165, r = 98;
  const angleOf = (i: number) => (-Math.PI / 2) + (2 * Math.PI * i) / n;
  const rings = [20, 40, 60, 80, 100].map(pct => {
    const rr = (r * pct) / 100;
    const pts = categories.map((_, i) => { const a = angleOf(i); return `${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`; }).join(" ");
    const isRef = pct === 60;
    return `<polygon points="${pts}" fill="none" stroke="${isRef ? "#9ca3af" : "#d1d5db"}" stroke-width="${isRef ? "1.1" : "0.9"}" stroke-dasharray="3 3"/>`;
  }).join("");
  const axes = categories.map((_, i) => {
    const a = angleOf(i);
    return `<line x1="${cx}" y1="${cy}" x2="${(cx + r * Math.cos(a)).toFixed(1)}" y2="${(cy + r * Math.sin(a)).toFixed(1)}" stroke="#d1d5db" stroke-width="0.9" stroke-dasharray="3 3"/>`;
  }).join("");
  const pt = (c: XcCategory, i: number) => { const a = angleOf(i), rr = (r * c.percentage) / 100; return [(cx + rr * Math.cos(a)).toFixed(1), (cy + rr * Math.sin(a)).toFixed(1)]; };
  const dataPts = categories.map((c, i) => pt(c, i).join(",")).join(" ");
  const dots = categories.map((c, i) => { const [x, y] = pt(c, i); return `<circle cx="${x}" cy="${y}" r="4.2" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.6"/>`; }).join("");
  const font = `font-family="${SANS}"`;
  const labels = categories.map((c, i) => {
    const a = angleOf(i), cosA = Math.cos(a), sinA = Math.sin(a), lr = r + 20;
    const lx = (cx + lr * cosA).toFixed(1), ly = cy + lr * sinA;
    const anchor = cosA > 0.25 ? "start" : cosA < -0.25 ? "end" : "middle";
    const dyName = sinA < -0.5 ? -4 : sinA > 0.5 ? 6 : 0;
    return `<text x="${lx}" y="${(ly + dyName).toFixed(1)}" text-anchor="${anchor}" ${font} font-size="11" font-weight="700" fill="#0f172a">${esc(c.name)}</text>`
      + `<text x="${lx}" y="${(ly + dyName + 14).toFixed(1)}" text-anchor="${anchor}" ${font} font-size="10.5" font-weight="800" fill="#1d4ed8">${c.percentage}%</text>`;
  }).join("");
  const ringLabels = [20, 40, 60, 80, 100].map(pct => `<text x="${cx + 4}" y="${(cy - (r * pct) / 100 + 3).toFixed(1)}" ${font} font-size="8.5" fill="#64748b">${pct}%</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" class="radar-svg" viewBox="0 0 380 335" width="256" height="226">${rings}${axes}${ringLabels}`
    + `<polygon points="${dataPts}" fill="rgba(29, 78, 216, 0.16)" stroke="#1d4ed8" stroke-width="2.2" stroke-linejoin="round"/>${dots}${labels}</svg>`;
}

const tierOf = (pct: number) => (pct >= 80 ? "high" : pct >= 60 ? "med" : "low");
const tierLabel = (pct: number) => (pct >= 80 ? "精通" : pct >= 60 ? "熟練" : "待加強");

// 內容超過一頁 A4 時（知識點、評語特別多），等比例縮小字級直到放得下；版面與配色不變
const BASE_PT = 9.5, MIN_PT = 7;
function useFitOnePage() {
  const outer = useRef<HTMLDivElement | null>(null);
  const inner = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const o = outer.current, el = inner.current;
    if (!o || !el) return;
    const cs = getComputedStyle(o);
    const avail = o.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    let pt = BASE_PT;
    o.style.fontSize = `${pt}pt`;
    while (el.scrollHeight > avail && pt > MIN_PT) {
      pt = Math.round((pt - 0.25) * 100) / 100;
      o.style.fontSize = `${pt}pt`;
    }
  });
  return { outer, inner };
}

export function XuezhuCupPage({ exam, subject, student, info, answer, school, setRef }: ReportPageProps) {
  const { outer, inner } = useFitOnePage();
  const d = xcSubjectData(exam, subject);
  const nonChoiceScore = typeof answer.extra?.nonChoice === "number" ? answer.extra.nonChoice : null;
  const r = d ? analyzeXuezhuCup(exam, subject, answer.answers as string[], d.nonChoice ? nonChoiceScore : null) : null;
  if (!d || !r) return null;

  const maxScoreVal = d.maxScore || 100;
  const ringPct = d.showTotalScore ? Math.max(0, Math.min(100, Math.round((r.totalScore / maxScoreVal) * 100))) : r.accuracyPct;
  const radius = 46, circumference = 2 * Math.PI * radius;
  const dashOffset = (circumference * (1 - ringPct / 100)).toFixed(2);
  const tierClass = r.gradeBand.startsWith("A") ? "tier-a" : r.gradeBand.startsWith("B") ? "tier-b" : "tier-c";
  const strokeColor = r.gradeBand.startsWith("A") ? "#1d4ed8" : r.gradeBand.startsWith("B") ? "#d97706" : "#dc2626";

  const kpis: [string, string][] = [
    ["答對題數", `${r.correctCount} / ${r.totalItems} 題`],
    ["選擇／填充答對率", `${r.accuracyPct}%`],
  ];
  if (d.nonChoice) kpis.push([d.nonChoice.displayLabel || "非選題得分", `${nonChoiceScore} / ${d.nonChoice.max ?? 6}`]);
  if (d.showTotalScore) kpis.push(["換算總分", `${r.totalScore} / ${maxScoreVal} 分`]);

  const radar = radarSvg(r.categories);

  return (
    <div ref={el => { outer.current = el; setRef?.(el); }} className="xcr">
      <div ref={inner}>
        <header className="report-header">
          <div className="brand-lockup">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={school.logo ?? "/xuezhu-cup/logo-xuezh.png"} className="brand-logo-img" alt={school.zh} />
            <div className="brand-divider" />
            <div className="logo">ACADEMIC<br />ANALYSIS REPORT</div>
          </div>
          <div className="report-title-wrap">
            <div className="report-title">{subject}學科能力深度評估報告</div>
            <div className="report-subtitle">{exam}・{subject}學科能力深度評估與診斷報告</div>
          </div>
        </header>

        <section className="info-section">
          <div className="info-card"><div className="info-label">測驗項目</div><div className="info-value">{exam}</div></div>
          <div className="info-card"><div className="info-label">測驗科目</div><div className="info-value">{subject}</div></div>
          <div className="info-card"><div className="info-label">學生姓名</div><div className="info-value">{student}</div></div>
          <div className="info-card"><div className="info-label">就讀學校</div><div className="info-value">{info.school ?? ""}</div></div>
        </section>

        <section className="summary-section">
          <div className="summary-dashboard">
            <div className="gauge-box">
              <svg className="gauge-svg" viewBox="0 0 120 120" width="76" height="76">
                <circle cx="60" cy="60" r={radius} fill="none" stroke="#dbeafe" strokeWidth="10" />
                <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="10" strokeLinecap="round" transform="rotate(-90 60 60)"
                  stroke={strokeColor} strokeDasharray={circumference.toFixed(2)} strokeDashoffset={dashOffset} />
                <text x="60" y="54" fontFamily={SANS} fontSize="24" fontWeight="900" fill="#0f172a" textAnchor="middle" dominantBaseline="central">
                  {d.showTotalScore ? `${r.totalScore}` : `${r.accuracyPct}%`}
                </text>
                <text x="60" y="74" fontFamily={SANS} fontSize="10" fontWeight="600" fill="#475569" textAnchor="middle">
                  {d.showTotalScore ? `/ ${maxScoreVal} 分` : "答對率"}
                </text>
              </svg>
              <div className="grade-meta">
                <div className="grade-meta-label">總學科能力等級</div>
                <div className={`score ${tierClass}`}>{r.gradeBand}</div>
              </div>
            </div>
            <div className="kpi-grid">
              {kpis.map(([label, value]) => (
                <div key={label} className="kpi-card"><div className="kpi-label">{label}</div><div className="kpi-value">{value}</div></div>
              ))}
            </div>
          </div>
        </section>

        <section className="analysis-section">
          <div className="section-header">
            <h3><span className="section-mark" />知識點熟練度分析</h3>
            <span className="section-subtitle">各單元掌握度與強弱項分布</span>
          </div>
          <div className="mastery-overview">
            <div className="mastery-legend">
              <span className="legend-item"><i className="legend-icon icon-high" />精通 (≥80%)：{r.counts.high} 項</span>
              <span className="legend-item"><i className="legend-icon icon-med" />熟練 (60–79%)：{r.counts.med} 項</span>
              <span className="legend-item"><i className="legend-icon icon-low" />待加強 (&lt;60%)：{r.counts.low} 項</span>
            </div>
          </div>
          <div className="chart-split-layout">
            <div className="radar-panel">
              <div className="radar-panel-title">領域能力雷達圖</div>
              <div style={{ lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: radar }} />
            </div>
            <div className="category-cards-list">
              {r.categories.map(cat => {
                const tier = tierOf(cat.percentage);
                return (
                  <div key={cat.name} className="cat-card">
                    <div className="cat-card-top">
                      <span className="cat-card-name">{cat.name}</span>
                      <span className="skill-bar-meta">
                        <span className="skill-bar-pct">{cat.percentage}%</span>
                        <span className={`skill-pill pill-${tier}`}>{tierLabel(cat.percentage)}</span>
                      </span>
                    </div>
                    <div className="skill-track"><div className={`skill-fill fill-${tier}`} style={{ width: `${cat.percentage}%` }} /></div>
                    <div className="cat-sub-skills">
                      {cat.items.map(it => (
                        <span key={it.name} className={`sub-skill-chip sub-${tierOf(it.percentage)}`}>{it.name} <b>{it.percentage}%</b></span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="assessment-section">
          <div className="section-header"><h3><span className="section-mark" />綜合能力評語</h3></div>
          <p>{r.message}</p>
          {(r.strong.length > 0 || r.weak.length > 0) && (
            <div className="assessment-chips">
              {r.strong.length > 0 && (
                <div className="chip-row"><span className="chip-row-label">優勢亮點：</span>{r.strong.map(n => <span key={n} className="tag-chip tag-strong">{n}</span>)}</div>
              )}
              {r.weak.length > 0 && (
                <div className="chip-row"><span className="chip-row-label">優先加強：</span>{r.weak.map(n => <span key={n} className="tag-chip tag-weak">{n}</span>)}</div>
              )}
            </div>
          )}
        </section>

        <section className="cram-school-label">
          <span className="cram-school-label-text">{school.zh}&nbsp;|&nbsp; 學生成績與學習分析報告</span>
        </section>
      </div>
    </div>
  );
}
