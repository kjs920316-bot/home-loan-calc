/**
 * 리포트 화면을 이미지/PDF로 만들어 공유·저장.
 * - 저장: 앱은 갤러리(사진 > 매매진단 앨범)에 쪽 단위 PNG 여러 장, 웹은 PDF 다운로드.
 *   긴 한 장짜리 이미지는 메신저 전송 때 줄어들어 글자가 뭉개지기 쉬워서 PDF와 같은 쪽 단위로 자른다.
 * - 공유 — 안드로이드 앱(Capacitor): 웹뷰는 navigator.share·blob 다운로드를 제대로 지원하지 않아서
 *   캐시 폴더에 파일을 쓰고 기기 공유 시트를 연다(여기서 "저장", 카톡, 드라이브 등 선택).
 *   웹: navigator.share(파일 지원 시) → 안 되면 다운로드.
 */

import { Capacitor, registerPlugin } from "@capacitor/core";
import { toCanvas } from "html-to-image";

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const GallerySave = registerPlugin<{ savePng(o: { data: string; fileName: string }): Promise<{ album: string }> }>("GallerySave");

/** 앱: 리포트를 쪽 단위 PNG로 잘라 갤러리에 저장. 웹: PDF 다운로드. 저장된 곳 안내 문구를 돌려준다 */
export async function saveReport(el: HTMLElement, baseName: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    download(await reportToPdfBlob(el), `${baseName}.pdf`);
    return "다운로드 폴더에 PDF로";
  }
  const pages = pageSlices(await renderCanvas(el));
  for (let i = 0; i < pages.length; i++) {
    const blob = await canvasToBlob(pages[i], "image/png");
    await GallerySave.savePng({ data: await blobToBase64(blob), fileName: `${baseName}_${i + 1}.png` });
  }
  return `갤러리(앨범 '매매진단')에 사진 ${pages.length}장으로`;
}

export async function shareOrDownload(blob: Blob, fileName: string, title: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    const { Share } = await import("@capacitor/share");
    const written = await Filesystem.writeFile({
      path: fileName,
      data: await blobToBase64(blob),
      directory: Directory.Cache,
    });
    await Share.share({ title, files: [written.uri] });
    return;
  }
  const file = new File([blob], fileName, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
  if (nav.canShare && nav.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title });
    return;
  }
  download(blob, fileName);
}

async function renderCanvas(el: HTMLElement): Promise<HTMLCanvasElement> {
  return toCanvas(el, { backgroundColor: "#f5f8fc", pixelRatio: 2 });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 변환 실패"))), type));
}

/** A4 세로 비율(여백 제외 194×281mm)로 자른 조각들. PDF 쪽과 같은 경계 */
const PAGE_RATIO = 281 / 194;
function pageSlices(canvas: HTMLCanvasElement): HTMLCanvasElement[] {
  const sliceH = Math.floor(canvas.width * PAGE_RATIO);
  const out: HTMLCanvasElement[] = [];
  for (let y = 0; y < canvas.height; y += sliceH) {
    const h = Math.min(sliceH, canvas.height - y);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = h;
    const ctx = slice.getContext("2d")!;
    ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    out.push(slice);
  }
  return out;
}

/** 긴 리포트 이미지를 A4 세로 페이지로 잘라 PDF로 만든다(텍스트 선택은 안 되는 이미지 PDF). */
export async function reportToPdfBlob(el: HTMLElement): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const canvas = await renderCanvas(el);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const margin = 8;
  const imgW = pdf.internal.pageSize.getWidth() - margin * 2;
  const pxPerMm = canvas.width / imgW;
  pageSlices(canvas).forEach((slice, page) => {
    if (page > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, imgW, slice.height / pxPerMm);
  });
  return pdf.output("blob");
}
