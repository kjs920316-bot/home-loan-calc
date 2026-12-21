/**
 * 리포트 화면을 이미지/PDF로 만들어 공유·저장.
 * - 저장: 앱은 문서 폴더에 바로 쓰고, 웹은 다운로드.
 * - 공유 — 안드로이드 앱(Capacitor): 웹뷰는 navigator.share·blob 다운로드를 제대로 지원하지 않아서
 *   캐시 폴더에 파일을 쓰고 기기 공유 시트를 연다(여기서 "저장", 카톡, 드라이브 등 선택).
 *   웹: navigator.share(파일 지원 시) → 안 되면 다운로드.
 */

import { Capacitor } from "@capacitor/core";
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

/** 앱: 휴대폰의 문서(Documents) 폴더에 바로 저장. 웹: 다운로드. 저장된 곳을 돌려준다 */
export async function saveToDevice(blob: Blob, fileName: string): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    download(blob, fileName);
    return "다운로드 폴더";
  }
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  await Filesystem.writeFile({ path: fileName, data: await blobToBase64(blob), directory: Directory.Documents, recursive: true });
  return "내 파일 앱의 Documents(문서) 폴더";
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

export async function reportToPngBlob(el: HTMLElement): Promise<Blob> {
  const canvas = await renderCanvas(el);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("이미지 변환 실패"))), "image/png")
  );
}

/** 긴 리포트 이미지를 A4 세로 페이지로 잘라 PDF로 만든다(텍스트 선택은 안 되는 이미지 PDF). */
export async function reportToPdfBlob(el: HTMLElement): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const canvas = await renderCanvas(el);
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 8;
  const imgW = pageW - margin * 2;
  const pxPerMm = canvas.width / imgW;
  const sliceHpx = Math.floor((pageH - margin * 2) * pxPerMm);

  for (let y = 0, page = 0; y < canvas.height; y += sliceHpx, page++) {
    const h = Math.min(sliceHpx, canvas.height - y);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = h;
    slice.getContext("2d")!.drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (page > 0) pdf.addPage();
    pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, imgW, h / pxPerMm);
  }
  return pdf.output("blob");
}
