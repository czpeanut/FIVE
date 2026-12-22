// 將多個 794×1123 的 A4 頁面元素截圖後組成一份 PDF 直接下載（與 FIVE 相同做法）
export async function capturePages(pdfDoc: import("jspdf").jsPDF | null, elements: HTMLElement[]): Promise<import("jspdf").jsPDF> {
  const html2canvas = (await import("html2canvas")).default;
  const { waitImages } = await import("@/lib/waitImages");
  const { jsPDF } = await import("jspdf");
  await document.fonts.ready;
  const pdf = pdfDoc ?? new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pw = pdf.internal.pageSize.getWidth();
  const ph = pdf.internal.pageSize.getHeight();
  // 新建的 jsPDF 自帶一頁空白頁，第一張圖直接放上去
  let first = pdfDoc === null;
  for (const el of elements) {
    // 學築盃成績單（.xcr）沿用原系統白底版面。html2canvas 量文字基線時會在「原頁面」插入一張小圖，
    // Tailwind 預設的 img{display:block} 會讓量測失準、整頁文字往下偏移；截圖期間暫時還原 img 的預設排版。
    const fix = el.classList.contains("xcr") ? document.createElement("style") : null;
    if (fix) { fix.textContent = "img{display:inline !important;vertical-align:baseline !important}"; document.head.appendChild(fix); }
    await waitImages(el);
    let canvas: HTMLCanvasElement;
    try {
      canvas = await html2canvas(el, { scale: 2, useCORS: true, backgroundColor: fix ? "#ffffff" : "#f2ecdd", logging: false });
    } finally {
      fix?.remove();
    }
    if (!first) pdf.addPage();
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pw, ph);
    first = false;
  }
  return pdf;
}
