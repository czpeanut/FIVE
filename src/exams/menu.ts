// 首頁選單用的系統清單（不引用題庫資料，避免首頁載入過大）
// usage：首頁標示的使用體系與用途（相近的系統靠這行區分），空字串表示不顯示
export const EXAM_MENU = [
  { id: "junior-mock", no: "03", seal: "模", level: "國中", title: "國中模考成績單", usage: "", desc: ["國二・國三模擬考", "等級判定・知識點熟練度"], tags: ["國二", "國三", "五科"] },
  { id: "elementary", no: "04", seal: "檢", level: "國小", title: "國小學力檢測成績單", usage: "粹學體系・私中入學能力檢測使用", desc: ["國小四～六年級", "五力指標・知識向度分析"], tags: ["小四～小六", "國英數"] },
  { id: "elementary-basic", no: "05", seal: "能", level: "國小", title: "國小學科能力檢測成績單", usage: "學築體系・小學入班檢測使用（原 Excel 版本更新）", desc: ["國語文・英語文・數學科", "能力雷達圖・綜合等級・排名"], tags: ["小四～小六", "國英數"] },
  { id: "xuezhu-cup", no: "06", seal: "盃", level: "國小", title: "學築盃學力競賽成績單", usage: "學築體系・2026學築盃學力競賽使用", desc: ["小五・小六（國語・英語・數學）", "總分等級・領域雷達圖・診斷評語"], tags: ["小五", "小六", "國英數"] },
] as const;

export function menuItem(id: string) {
  return EXAM_MENU.find(m => m.id === id)!;
}
