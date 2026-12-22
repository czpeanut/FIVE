// 截圖（html2canvas）前等頁面中的圖片（如補習班 Logo）載入完成，避免 PDF 少了 Logo
export async function waitImages(el: HTMLElement, timeoutMs = 5000): Promise<void> {
  const imgs = Array.from(el.querySelectorAll("img")).filter(img => !img.complete);
  if (imgs.length === 0) return;
  await Promise.race([
    Promise.all(imgs.map(img => new Promise<void>(r => { img.addEventListener("load", () => r(), { once: true }); img.addEventListener("error", () => r(), { once: true }); }))),
    new Promise<void>(r => setTimeout(r, timeoutMs)),
  ]);
}
