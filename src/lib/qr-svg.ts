import QRCode from "qrcode";

/**
 * A QR code as an <svg> string: it prints sharp at any size and needs no
 * canvas, so a receipt can be built without waiting. ⚠️ COPIED verbatim to the desktop.
 */
export function qrSvg(text: string, size = "32mm"): string {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = modules.size, quiet = 4, all = n + quiet * 2;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (modules.get(y, x)) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${all} ${all}" width="${size}" height="${size}" shape-rendering="crispEdges" style="display:block;margin:0 auto"><path fill="#fff" d="M0 0h${all}v${all}H0z"/><path fill="#000" d="${path}"/></svg>`;
}
