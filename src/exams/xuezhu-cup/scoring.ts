// 學築盃學力競賽成績單計分邏輯。
// 逐行移植自行政端提供的新版 script.js（getGradeBand / normalizeFillAnswer / analyzeAndGenerateReport /
// getSkillCategory / buildSkillCategories / 評語矩陣）。計算方式、分類規則、評語文字皆維持原樣。
import rawData from "./data.json";
import comments from "./comments.json";

export interface XcQuestion { id: number; correct: string; skill: string[]; weight: number }
export interface XcNonChoice { label: string; displayLabel?: string; min?: number; max?: number; step?: number; placeholder?: string }
export interface XcSubjectData {
  maxScore?: number; skills: string[]; questions: XcQuestion[];
  showTotalScore?: boolean; inputMode?: "fill"; hasNonChoice?: boolean;
  nonChoice?: XcNonChoice;
  weightedConfig?: { choiceWeight?: number; nonChoiceWeight?: number; nonChoiceMax?: number };
}
type Thresholds = Record<string, number>;
interface BandCfg { mode?: string; thresholds?: Thresholds; nonChoiceBands?: Record<string, Thresholds> }
type ExamData = { gradeBands?: Record<string, BandCfg> } & Record<string, unknown>;

export const XC_DATA = rawData as unknown as Record<string, ExamData>;
export const XC_EXAMS: string[] = Object.keys(XC_DATA);

type Comment = { summary: string; advice: string };
type CatComment = { comment: string; advice: string };
const COMMENT_MATRIX = (comments as unknown as { COMMENT_MATRIX: Record<string, Record<string, Record<string, Comment>>> }).COMMENT_MATRIX;
const CATEGORY_COMMENT_MATRIX = (comments as unknown as { CATEGORY_COMMENT_MATRIX: Record<string, Record<string, Record<string, Record<string, CatComment>>>> }).CATEGORY_COMMENT_MATRIX;

export function xcSubjects(exam: string): string[] {
  return Object.keys(XC_DATA[exam] ?? {}).filter(k => k !== "gradeBands");
}
export function xcSubjectData(exam: string, subject: string): XcSubjectData | null {
  if (subject === "gradeBands") return null;
  return (XC_DATA[exam]?.[subject] as XcSubjectData | undefined) ?? null;
}

// ====== 階段 × 科目 對應 ======
export function resolveStageAndSubject(studentGrade: string, subjectName: string) {
  const isElementary = /小五|小六|國小/.test(String(studentGrade || ""));
  const stage = isElementary ? "國小" : "國中";
  const subjMap: Record<string, string> = { 國語: "國語", 國文: "國文", 英語: "英語", 英文: "英文", 數學: "數學", 自然: "自然", 社會: "社會" };
  let subjKey = subjMap[subjectName] || subjectName;
  if (stage === "國小" && subjKey === "國文") subjKey = "國語";
  if (stage === "國小" && subjKey === "英文") subjKey = "英語";
  if (stage === "國中" && subjKey === "國語") subjKey = "國文";
  if (stage === "國中" && subjKey === "英語") subjKey = "英文";
  return { stage, subjKey };
}

function getCategoryTierKey(pct: number) {
  if (pct >= 80) return "high_80_100";
  if (pct >= 60) return "med_60_79";
  return "low_0_59";
}

export function getCategoryComment(studentGrade: string, subjectName: string, catName: string, pct: number): CatComment | null {
  const { stage, subjKey } = resolveStageAndSubject(studentGrade, subjectName);
  return CATEGORY_COMMENT_MATRIX?.[stage]?.[subjKey]?.[catName]?.[getCategoryTierKey(pct)] || null;
}

export function getAssessmentFromMatrix(studentGrade: string, subjectName: string, gradeBand: string): Comment {
  const { stage, subjKey } = resolveStageAndSubject(studentGrade, subjectName);
  const entry = COMMENT_MATRIX?.[stage]?.[subjKey]?.[gradeBand];
  if (entry) return entry;
  return {
    summary: `本次 ${subjectName} 測驗等級為 ${gradeBand}。`,
    advice: "建議針對錯題進行系統性整理與複習，逐步提升各單元掌握度。",
  };
}

// ====== 知識點領域分類 ======
export function getSkillCategory(skillName: string, subjectName: string): string {
  const n = String(skillName || "");
  if (subjectName === "數學") {
    if (/比|比例|分數|小數|位值|分配律|四則/.test(n)) return "數與比例運算";
    if (/因數|倍數/.test(n)) return "因數與倍數";
    if (/圓|扇形|面積|周長|三角|四邊|多邊|立體|展開圖|幾何|圖形/.test(n)) return "幾何與圖形";
    if (/速率|追趕|規律|數列|間隔|植樹/.test(n)) return "速率與規律";
    if (/和差|雞兔|數量|聯立|最佳化|應用|代數|函數|統計|機率/.test(n)) return "邏輯與應用推論";
    return "綜合數學概念";
  }
  if (subjectName === "國語" || subjectName === "國文") {
    if (/字音|字形|詞義|詞性|詞語|成語|謎語|題辭|代稱/.test(n)) return "字詞與成語";
    if (/修辭|擬人|譬喻|雙關|反語|句/.test(n)) return "修辭與語句";
    if (/古詩|文言|諺語|習俗|名言/.test(n)) return "古詩文與文化";
    if (/主旨|病句|邏輯|改寫|結構/.test(n)) return "語意邏輯與結構";
    if (/閱讀|細節|推論|實驗/.test(n)) return "閱讀理解與推論";
    return "綜合語文能力";
  }
  if (subjectName === "英語" || subjectName === "英文") {
    if (/字彙|單字|生活用語/.test(n)) return "字彙與用語";
    if (/動詞|時態|助動詞|冠詞|介系詞|代名詞|進行式/.test(n)) return "核心文法";
    if (/句型|祈使|疑問|數量/.test(n)) return "句型與結構";
    if (/圖表|表格|資訊/.test(n)) return "圖表與生活資訊";
    if (/閱讀|對話|推論|主旨|細節|脈絡/.test(n)) return "文章閱讀理解";
    return "綜合英語能力";
  }
  if (subjectName === "自然") {
    if (/實驗|探究|觀察|測量/.test(n)) return "科學探究與實驗";
    if (/力|運動|電|磁|光|熱|能量|波/.test(n)) return "物理與能量";
    if (/物質|反應|酸鹼|氧化|元素|分子/.test(n)) return "物質與化學";
    if (/生物|細胞|生態|遺傳|演化|人體/.test(n)) return "生命科學";
    if (/地球|天文|氣象|地質|板塊/.test(n)) return "地球科學";
    return "綜合自然概念";
  }
  if (subjectName === "社會") {
    if (/地理|氣候|地形|區域|地圖/.test(n)) return "地理與環境";
    if (/歷史|朝代|文化|文明|近代/.test(n)) return "歷史變遷";
    if (/公民|法律|權利|政府|民主|經濟/.test(n)) return "公民與社會";
    return "綜合社會概念";
  }
  return "綜合能力";
}

export type XcLevel = "精通" | "熟練" | "待加強";
export interface XcSkill { name: string; percentage: number; level: XcLevel }
export interface XcCategory { name: string; percentage: number; items: XcSkill[] }

export function buildSkillCategories(skillRaw: XcSkill[], subjectName: string): XcCategory[] {
  const map = new Map<string, XcSkill[]>();
  skillRaw.forEach(item => {
    const cat = getSkillCategory(item.name, subjectName);
    if (!map.has(cat)) map.set(cat, []);
    map.get(cat)!.push(item);
  });
  // 若分類數少於 3（例如題目高度集中），改以單一知識點作為向度以維持雷達圖多邊形
  if (map.size < 3 && skillRaw.length >= 3) {
    return skillRaw.slice(0, 8).map(item => ({ name: item.name, percentage: item.percentage, items: [item] }));
  }
  return Array.from(map.entries()).map(([catName, items]) => {
    const avg = Math.round(items.reduce((acc, it) => acc + it.percentage, 0) / items.length);
    return { name: catName, percentage: avg, items };
  });
}

export function getLevel(percentage: number): XcLevel {
  if (percentage >= 80) return "精通";
  if (percentage >= 60) return "熟練";
  return "待加強";
}

export function getGradeBand(studentGrade: string, subjectName: string, correctCount: number, totalScore: number, nonChoiceScore: number | null): string {
  const order = ["A++", "A+", "A", "B++", "B+", "B"];
  const cfg = XC_DATA?.[studentGrade]?.gradeBands?.[subjectName];
  if (cfg) {
    const mode = typeof cfg.mode === "string" ? cfg.mode : "correct";
    let thresholds: Thresholds | undefined = cfg.thresholds ? cfg.thresholds : (cfg as unknown as Thresholds);
    let v = mode === "score" ? Number(totalScore) : Number(correctCount);
    if (mode === "nonChoiceCorrect") {
      if (!Number.isInteger(nonChoiceScore)) return "—";
      thresholds = cfg.nonChoiceBands?.[String(nonChoiceScore)];
      v = Number(correctCount);
    }
    if (!thresholds || !Number.isFinite(v)) return "—";
    for (const band of order) {
      const minVal = Number(thresholds[band]);
      if (Number.isFinite(minVal) && v >= minVal) return band;
    }
    return "C";
  }
  return "—";
}

// ====== 填充題答案正規化與比對（不改動原卷答案）======
// 與讀卡程式（test-output-sys/grader/grade_scans.py 的 normalize_math_answer）採相同規則，
// 確保手動填答與讀卡匯入的判定一致：全形轉半形、去掉「約／共／每分鐘」等前導詞、「又」轉帶分數、
// 中文時間「9時12分」與英文時間「9hr12min」→ 9:12、剝除單位（含清單外的量詞，如 人／次／枚）、09:12 與 9:12 視為一致。
const UNIT_PATTERN = new RegExp(
  "(平方公尺|平方公分|平方公里|立方公分|立方公尺|分鐘後|分鐘|小時|公升|毫升|公斤|公克|公尺|公分|公里|" +
  "m\\^?2|cm\\^?2|km\\^?2|m²|cm²|min後|min|sec|hr|kg|km|cm|ml|g|m|l|s|" +
  "包|根|秒|段|元|輛|盞|題|支|枝|張|條|個|本|位|顆|只|隻|倍|度|分|時|後)+$", "i");
const NUMBER_THEN_TEXT = /^(\d+(?:\.\d+)?(?: \d+\/\d+|\/\d+)?)\s*([^\d\s/:.].*)$/;

function stripTrailingUnitText(s: string): string {
  const m = s.match(NUMBER_THEN_TEXT);
  if (!m) return s;
  const rest = m[2].replace(/\^[23]|[²³]/g, "");
  return /\d/.test(rest) ? s : m[1];
}

export function normalizeFillAnswer(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  let s = String(raw).trim();
  s = s.replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, " ").trim();
  s = s.replace(/^(每分鐘|大約|約|共|剩|還剩)\s*/, "");
  s = s.replace(/又/g, " ");
  const zhTime = s.match(/^0?(\d{1,2})\s*[時點]\s*(\d{1,2})\s*分?$/);
  if (zhTime) return `${Number(zhTime[1])}:${String(Number(zhTime[2])).padStart(2, "0")}`;
  const enTime = s.match(/^0?(\d{1,2})\s*(?:hrs?|h)\s*(\d{1,2})\s*(?:mins?|m)?$/i);
  if (enTime) return `${Number(enTime[1])}:${String(Number(enTime[2])).padStart(2, "0")}`;
  s = s.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 2; i++) {
    const stripped = s.replace(UNIT_PATTERN, "").trim();
    if (stripped === s) break;
    s = stripped;
  }
  s = s.replace(/\s*\/\s*/g, "/").replace(/\s*:\s*/g, ":").replace(/\s+/g, " ").trim();
  s = stripTrailingUnitText(s);
  const time = s.match(/^0?(\d{1,2}):(\d{2})$/);
  if (time) return `${Number(time[1])}:${time[2]}`;
  return s.toUpperCase();
}
export function isFillAnswerCorrect(studentAns: string, correctAns: string): boolean {
  const a = normalizeFillAnswer(studentAns), b = normalizeFillAnswer(correctAns);
  if (!a || !b) return false;
  return a === b;
}

export interface XcResult {
  correctCount: number; totalItems: number; accuracyPct: number;
  totalScore: number; maxScore: number; showTotalScore: boolean;
  nonChoice: { label: string; score: number; max: number } | null;
  gradeBand: string;
  skills: XcSkill[]; counts: { high: number; med: number; low: number };
  categories: XcCategory[];
  strong: string[]; weak: string[];
  message: string;
}

export function analyzeXuezhuCup(exam: string, subjectName: string, answers: string[], nonChoiceScore: number | null): XcResult | null {
  const quizData = xcSubjectData(exam, subjectName);
  if (!quizData) return null;
  const nonChoiceCfg = quizData.nonChoice || null;
  const isLegacyMathNonChoice = !nonChoiceCfg && quizData.hasNonChoice !== false && quizData.inputMode !== "fill" && subjectName === "數學";
  const nc = nonChoiceCfg || isLegacyMathNonChoice ? nonChoiceScore : null;

  const isFillMode = quizData.inputMode === "fill";

  let totalScore = 0, correctCount = 0;
  const skillScores: Record<string, number> = {}, skillMaxScores: Record<string, number> = {};
  quizData.skills.forEach(s => { skillScores[s] = 0; skillMaxScores[s] = 0; });
  quizData.questions.forEach((q, i) => {
    const perSkill = q.weight / q.skill.length;
    // 逐題比對（讀卡匯入可能有空白題，不能用串接字串比，否則後面的題號會錯位）
    const ans = (answers[i] || "").trim();
    const isCorrect = isFillMode ? isFillAnswerCorrect(ans, q.correct) : ans.toUpperCase() === q.correct;
    if (isCorrect) {
      totalScore += q.weight;
      correctCount += 1;
      q.skill.forEach(s => { skillScores[s] += perSkill; });
    }
    q.skill.forEach(s => { skillMaxScores[s] += perSkill; });
  });

  // 會考加權計分（國小英語：單選 80% + 翻譯 20%）
  if (quizData.weightedConfig && quizData.questions.length > 0) {
    const wc = quizData.weightedConfig;
    const choicePart = (correctCount / quizData.questions.length) * (wc.choiceWeight ?? 80);
    const nonChoicePart = nc !== null && wc.nonChoiceMax ? (nc / wc.nonChoiceMax) * (wc.nonChoiceWeight ?? 20) : 0;
    totalScore = Math.round((choicePart + nonChoicePart) * 10) / 10;
  }

  const skills = quizData.skills.map(s => {
    const score = skillScores[s] || 0;
    const max = skillMaxScores[s] || 1;
    const pct = Math.round((score / max) * 100);
    return { name: s, percentage: pct, level: getLevel(pct) };
  }).sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));

  const gradeBand = getGradeBand(exam, subjectName, correctCount, totalScore, nc);
  const totalItems = quizData.questions.length;
  const accuracyPct = totalItems > 0 ? Math.round((correctCount / totalItems) * 100) : 0;

  const counts = {
    high: skills.filter(s => s.percentage >= 80).length,
    med: skills.filter(s => s.percentage >= 60 && s.percentage < 80).length,
    low: skills.filter(s => s.percentage < 60).length,
  };
  const categories = buildSkillCategories(skills, subjectName);

  // 綜合評語（整體等級矩陣 + 各向度答對率診斷）
  const strong = skills.filter(s => s.percentage >= 80).map(s => s.name);
  const weak = skills.filter(s => s.percentage < 60).map(s => s.name);
  const matrixEntry = getAssessmentFromMatrix(exam, subjectName, gradeBand);
  const ncLabel = nonChoiceCfg?.displayLabel || "非選題得分";

  let scoreLine = `本次 ${subjectName} 答對 ${correctCount} / ${totalItems} 題`;
  if (nonChoiceCfg) scoreLine += `，${ncLabel} ${nc} 分`;
  else if (isLegacyMathNonChoice) scoreLine += `，非選題得分 ${nc} 分`;
  if (quizData.showTotalScore) scoreLine += `，換算總分 ${totalScore} 分`;
  scoreLine += `（等級 ${gradeBand}）。`;

  const diagLines: string[] = [];
  const topCats = [...categories].filter(c => c.percentage >= 80).sort((a, b) => b.percentage - a.percentage);
  if (topCats.length) {
    const top = topCats[0];
    const cEntry = getCategoryComment(exam, subjectName, top.name, top.percentage);
    if (cEntry) diagLines.push(`【優勢向度｜${top.name} ${top.percentage}%】${cEntry.comment}`);
  }
  const weakCatsSorted = [...categories].filter(c => c.percentage < 60).sort((a, b) => a.percentage - b.percentage);
  const medCatsSorted = [...categories].filter(c => c.percentage >= 60 && c.percentage < 80).sort((a, b) => a.percentage - b.percentage);
  const focusCats = weakCatsSorted.length ? weakCatsSorted.slice(0, 2) : medCatsSorted.slice(0, 2);
  focusCats.forEach(fc => {
    const cEntry = getCategoryComment(exam, subjectName, fc.name, fc.percentage);
    if (cEntry) {
      const tag = fc.percentage < 60 ? "待加強" : "可再精進";
      diagLines.push(`【${tag}｜${fc.name} ${fc.percentage}%】${cEntry.comment} 建議：${cEntry.advice}`);
    }
  });
  const { stage: curStage, subjKey: curSubj } = resolveStageAndSubject(exam, subjectName);
  if (curStage === "國小" && curSubj === "英語" && nc !== null) {
    const ncPct = Math.round((nc / 6) * 100);
    const ncEntry = getCategoryComment(exam, subjectName, "翻譯題(非選0-6)", ncPct);
    if (ncEntry) diagLines.push(`【翻譯表現｜${nc} / 6 分】${ncEntry.comment}${ncPct < 80 ? " 建議：" + ncEntry.advice : ""}`);
  } else if (curStage === "國中" && curSubj === "數學" && nc !== null) {
    const ncPct = Math.round((nc / 6) * 100);
    const ncEntry = getCategoryComment(exam, subjectName, "非選題(0-6分)", ncPct);
    if (ncEntry) diagLines.push(`【非選表達｜${nc} / 6 分】${ncEntry.comment}${ncPct < 80 ? " 建議：" + ncEntry.advice : ""}`);
  }
  const cleanDiag = diagLines.map(l => l.replace(/^【[^】]+】/, "")).join(" ");
  const message = `${scoreLine}${matrixEntry.summary}${cleanDiag ? " " + cleanDiag : ""} ${matrixEntry.advice}`;

  return {
    correctCount, totalItems, accuracyPct, totalScore, maxScore: quizData.maxScore || 100,
    showTotalScore: !!quizData.showTotalScore,
    nonChoice: nonChoiceCfg ? { label: ncLabel, score: nc as number, max: nonChoiceCfg.max ?? 6 } : isLegacyMathNonChoice ? { label: "非選題得分", score: nc as number, max: 6 } : null,
    gradeBand, skills, counts, categories, strong, weak, message,
  };
}
