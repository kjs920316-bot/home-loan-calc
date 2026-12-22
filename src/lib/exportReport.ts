/**
 * 리포트 화면을 이미지/PDF로 만들어 공유·저장.
 * - 앨범 저장: 앱은 갤러리(사진 > 매매진단 앨범)에 리포트 전체를 사진 한 장으로(사용자 결정 2026-12-22), 웹은 PNG 다운로드.
 *   쪽 단위로 나눈 것은 PDF(공유) 쪽에서 쓴다. 메신저로 보내면 긴 사진은 줄어들 수 있어 그때는 PDF가 낫다.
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

/** 앱: 리포트 전체를 PNG 한 장으로 갤러리에 저장. 웹: PNG 다운로드. 저장된 곳 안내 문구를 돌려준다 */
export async function saveReport(el: HTMLElement, baseName: string): Promise<string> {
  const blob = await canvasToBlob(await renderCanvas(el), "image/png");
  if (!Capacitor.isNativePlatform()) {
    download(blob, `${baseName}.png`);
    return "다운로드 폴더에 사진 한 장으로";
  }
  await GallerySave.savePng({ data: await blobToBase64(blob), fileName: `${baseName}.png` });
  return "갤러리(앨범 '매매진단')에 사진 한 장으로";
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

/** 캔버스 한 변 상한 — 안드로이드 웹뷰·갤러리에서 안전한 크기(가정값). 리포트가 길면 해상도를 낮춰 맞춘다 */
const MAX_CANVAS_PX = 16_000;

async function renderCanvas(el: HTMLElement): Promise<HTMLCanvasElement> {
  const pixelRatio = Math.min(2, MAX_CANVAS_PX / Math.max(1, el.scrollHeight));
  return toCanvas(el, { backgroundColor: "#f5f8fc", pixelRatio });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 변환 실패"))), type));
}

/** A4 세로 비율(여백 제외 194×281mm)로 자른 조각들. PDF 쪽과 같은 경계 */
const PAGE_RATIO = 281 / 194;

/** y에서 위로 올라가며 글자가 없는 줄(가로로 색이 거의 같은 줄)을 찾는다. 못 찾으면 y 그대로 → 글자가 반으로 잘리지 않게 */
function quietRowAbove(canvas: HTMLCanvasElement, y: number, maxBack: number): number {
  // 글자가 지나가지 않는 줄 = 바로 위·아래 줄과 픽셀이 거의 같은 줄.
  // (카드 세로 테두리처럼 위아래로 이어지는 선은 같은 값이라 방해가 되지 않는다)
  const ctx = canvas.getContext("2d");
  if (!ctx) return y;
  const top = Math.max(1, y - maxBack);
  const h = Math.min(canvas.height, y + 1) - (top - 1);
  const { data } = ctx.getImageData(0, top - 1, canvas.width, h);
  const rowW = canvas.width * 4;
  const same = (a: number, b: number) => {
    for (let x = 0; x < canvas.width; x += 2) {
      const i = a * rowW + x * 4;
      const j = b * rowW + x * 4;
      if (Math.abs(data[i] + data[i + 1] + data[i + 2] - (data[j] + data[j + 1] + data[j + 2])) > 24) return false;
    }
    return true;
  };
  for (let row = h - 2; row >= 1; row--) {
    if (same(row, row - 1) && same(row, row + 1)) return top - 1 + row;
  }
  return y;
}

function pageSlices(canvas: HTMLCanvasElement): HTMLCanvasElement[] {
  const fullH = Math.floor(canvas.width * PAGE_RATIO);
  const out: HTMLCanvasElement[] = [];
  for (let y = 0; y < canvas.height; ) {
    const end = y + fullH >= canvas.height ? canvas.height : quietRowAbove(canvas, y + fullH, Math.floor(fullH * 0.2));
    const h = Math.max(1, end - y);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = h;
    const ctx = slice.getContext("2d")!;
    ctx.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    out.push(slice);
    y += h;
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
