import { NextResponse } from "next/server";

// 答案卷上傳服務設定（Google Apps Script 網頁應用程式）。於 Vercel 環境變數設定（改完按 Redeploy 即生效，不必改程式）：
//   SCAN_UPLOAD_URL    Apps Script 部署後的網頁應用程式網址（https://script.google.com/macros/s/…/exec）
//   SCAN_UPLOAD_TOKEN  與 Apps Script 指令碼屬性 UPLOAD_TOKEN 相同
// 這組金鑰只能把 PDF 放進「01_待閱卷」與讀取上傳進度，無法修改成績。
export const dynamic = "force-dynamic";

export function GET() {
  const url = process.env.SCAN_UPLOAD_URL ?? "", token = process.env.SCAN_UPLOAD_TOKEN ?? "";
  const okUrl = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)
    || (process.env.SCAN_UPLOAD_ALLOW_LOCAL === "1" && /^http:\/\/127\.0\.0\.1:\d+\/exec$/.test(url)); // 僅供本機測試
  if (!okUrl || token.length < 16) {
    return NextResponse.json({ configured: false });
  }
  return NextResponse.json({ configured: true, url, token });
}
