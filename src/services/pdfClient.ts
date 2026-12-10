import type { ReportSnapshot } from '../types/domain';

export async function checkPdfServerHealth(): Promise<boolean> {
  try {
    const res = await fetch('/api/health');
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

export async function generatePdfBlob(
  snapshot: ReportSnapshot,
  filename: string
): Promise<Blob> {
  const res = await fetch('/api/generate-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ snapshot, filename }),
  });

  const ct = res.headers.get('content-type') || '';
  if (!res.ok || !ct.includes('application/pdf')) {
    let message = 'Server PDF engine unavailable.';
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson.error) message = errJson.error;
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  return res.blob();
}

export interface CanvasBlock {
  top: number;
  bottom: number;
}

const PDF_BRAND_PALETTES = {
  green: {
    accent: '#173F35',
    accentDark: '#0F2B24',
    accentTint: '#EDF5F1',
    forestRgb: '23 63 53',
    forestLightRgb: '34 89 75',
    forestDarkRgb: '15 43 36',
  },
  navy: {
    accent: '#13294B',
    accentDark: '#0B1A33',
    accentTint: '#EDF2FA',
    forestRgb: '19 41 75',
    forestLightRgb: '30 63 115',
    forestDarkRgb: '11 26 51',
  },
  maroon: {
    accent: '#5E1724',
    accentDark: '#420E18',
    accentTint: '#FAF0F2',
    forestRgb: '94 23 36',
    forestLightRgb: '125 33 50',
    forestDarkRgb: '66 14 24',
  },
} as const;

function buildPrintCloneCss(brandKey: keyof typeof PDF_BRAND_PALETTES): string {
  const palette = PDF_BRAND_PALETTES[brandKey] ?? PDF_BRAND_PALETTES.green;
  return `
    :root, :root[data-theme="light"] {
      color-scheme: light !important;
      --sd-forest-rgb: ${palette.forestRgb} !important;
      --sd-forest-light-rgb: ${palette.forestLightRgb} !important;
      --sd-forest-dark-rgb: ${palette.forestDarkRgb} !important;
      --sd-ivory-rgb: 244 240 230 !important;
      --sd-ivory-soft-rgb: 250 248 243 !important;
      --sd-surface-rgb: 255 255 255 !important;
      --sd-bronze-rgb: 167 123 79 !important;
      --sd-bronze-light-rgb: 192 150 107 !important;
      --sd-bronze-soft-rgb: 237 228 214 !important;
      --sd-border-rgb: 213 204 185 !important;
      --sd-ink-rgb: 19 29 26 !important;
      --sd-muted-rgb: 74 88 83 !important;
    }
    .print-sheet {
      --pdf-accent: ${palette.accent} !important;
      --pdf-accent-dark: ${palette.accentDark} !important;
      --pdf-accent-tint: ${palette.accentTint} !important;
      width: 960px !important;
      max-width: 960px !important;
      margin: 0 !important;
      padding: 6px 10px 4px 10px !important;
      border: none !important;
      box-shadow: none !important;
      background-color: #FFFFFF !important;
      color: #131D1A !important;
    }
    .print-sheet .sd-corner-brackets::before,
    .print-sheet .sd-corner-brackets::after {
      display: none !important;
    }
    .print-sheet .table-wrapper {
      overflow: visible !important;
      container-type: normal !important;
    }
    .print-sheet table {
      width: 100% !important;
      min-width: 0 !important;
    }
    .print-sheet .sd-stamp {
      display: inline-block !important;
      padding: 3px 9px 5px 9px !important;
      line-height: 1.05 !important;
    }
    .print-sheet [data-pdf-badge] {
      display: inline-block !important;
      padding: 5px 10px 4px 10px !important;
      line-height: 1.05 !important;
    }
    .print-sheet [data-pdf-action-btn] {
      display: inline-block !important;
      padding: 5px 10px 5px 10px !important;
      line-height: 1.1 !important;
    }
    *, *::before, *::after {
      animation: none !important;
      animation-timeline: auto !important;
      transition: none !important;
      filter: none !important;
      backdrop-filter: none !important;
    }
    .sd-page-enter,
    .sd-scroll-reveal,
    .print-sheet,
    .print-sheet * {
      opacity: 1 !important;
      transform: none !important;
    }
  `;
}

function collectAtomicBlocks(root: HTMLElement, rootRect: DOMRect): CanvasBlock[] {
  const blocks: CanvasBlock[] = [];
  root.querySelectorAll<HTMLElement>('[data-pdf-block]').forEach((el) => {
    const r = el.getBoundingClientRect();
    const top = Math.max(0, r.top - rootRect.top);
    const bottom = Math.max(top, r.bottom - rootRect.top);
    if (bottom > top) blocks.push({ top, bottom });
  });
  return blocks;
}

function applyPrintCloneStyles(clonedDoc: Document, clonedElement: HTMLElement): void {
  const rawBrand = document.documentElement.dataset.brandTheme;
  const brandKey: keyof typeof PDF_BRAND_PALETTES =
    rawBrand === 'navy' || rawBrand === 'maroon' ? rawBrand : 'green';

  const meta = clonedDoc.querySelector('meta[name="color-scheme"]');
  if (meta) meta.setAttribute('content', 'light');
  clonedDoc.documentElement.dataset.theme = 'light';
  clonedDoc.documentElement.dataset.brandTheme = brandKey;

  // Snapshot loaded same-origin <link> stylesheets into inline <style> so html2canvas
  // never falls back to unstyled Times New Roman if network/CDN asset hashes change.
  const inlinedCssParts: string[] = [];
  const inlinedHrefs = new Set<string>();
  for (const sheet of Array.from(document.styleSheets)) {
    if (!(sheet.ownerNode instanceof HTMLLinkElement) || !sheet.href) continue;
    try {
      const rulesText = Array.from(sheet.cssRules)
        .map((r) => r.cssText)
        .join('\n');
      if (rulesText) {
        inlinedCssParts.push(rulesText);
        inlinedHrefs.add(sheet.href);
      }
    } catch {
      // Cross-origin stylesheets (e.g. Google Fonts) cannot be read via cssRules
    }
  }

  if (inlinedCssParts.length > 0) {
    clonedDoc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]').forEach((link) => {
      if (inlinedHrefs.has(link.href)) link.remove();
    });
    const inlinedStyle = clonedDoc.createElement('style');
    inlinedStyle.textContent = inlinedCssParts.join('\n');
    clonedDoc.head.appendChild(inlinedStyle);
  }

  const style = clonedDoc.createElement('style');
  style.textContent = buildPrintCloneCss(brandKey);
  clonedDoc.head.appendChild(style);

  let ancestor = clonedElement.parentElement;
  while (ancestor) {
    ancestor.style.opacity = '1';
    ancestor.style.transform = 'none';
    ancestor.style.animation = 'none';
    ancestor = ancestor.parentElement;
  }
  clonedElement.style.opacity = '1';
  clonedElement.style.transform = 'none';
  clonedElement.style.animation = 'none';
  clonedElement.style.boxShadow = 'none';
  clonedElement.style.backgroundColor = '#FFFFFF';
}

export function computePageSliceRanges(
  canvasHeight: number,
  maxSlicePx: number,
  blocks: CanvasBlock[]
): Array<{ startY: number; endY: number }> {
  const lastBlockBottom =
    blocks.length > 0 ? Math.max(...blocks.map((b) => b.bottom)) : canvasHeight;
  const effectiveHeight = Math.min(canvasHeight, lastBlockBottom + 24);

  const ranges: Array<{ startY: number; endY: number }> = [];
  let cursorY = 0;

  while (cursorY < effectiveHeight - 4) {
    if (blocks.length > 0 && !blocks.some((b) => b.bottom > cursorY + 4)) {
      break;
    }

    let sliceEnd = Math.min(effectiveHeight, cursorY + maxSlicePx);

    if (sliceEnd < effectiveHeight) {
      const straddling = blocks.filter((b) => b.top < sliceEnd && b.bottom > sliceEnd);
      if (straddling.length > 0) {
        const earliestTop = Math.min(...straddling.map((b) => b.top));
        if (earliestTop > cursorY + 16) {
          sliceEnd = Math.max(cursorY + 1, earliestTop - 2);
        }
      }
    }

    if (sliceEnd <= cursorY) break;
    ranges.push({ startY: cursorY, endY: sliceEnd });
    cursorY = sliceEnd;
  }

  return ranges;
}

/**
 * Browser-native A4 PDF generator for static hosting (e.g. Vercel / GitHub Pages)
 * when the local Playwright server is not running.
 * Locks capture width to canonical desktop A4 proportions, measures blocks inside
 * the print clone, and splits pages strictly between atomic blocks without empty trailing pages.
 */
export async function generateBrowserPdfBlob(element: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const fallbackRect = element.getBoundingClientRect();
  const fallbackBlocks = collectAtomicBlocks(element, fallbackRect);

  let capturedHeight = 0;
  let capturedBlocks: CanvasBlock[] = [];

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    windowWidth: 1120,
    backgroundColor: '#FFFFFF',
    logging: false,
    onclone: (clonedDoc, clonedElement) => {
      applyPrintCloneStyles(clonedDoc, clonedElement);
      const cloneRect = clonedElement.getBoundingClientRect();
      if (cloneRect.height > 0) {
        capturedHeight = cloneRect.height;
        capturedBlocks = collectAtomicBlocks(clonedElement, cloneRect);
      }
    },
  });

  const cssHeight = capturedHeight > 0 ? capturedHeight : fallbackRect.height;
  const cssBlocks = capturedBlocks.length > 0 ? capturedBlocks : fallbackBlocks;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 10;
  const usableWidth = pageWidth - margin * 2;
  const usableHeight = pageHeight - margin * 2;

  const scaleY = cssHeight > 0 ? canvas.height / cssHeight : 2;
  const mmPerCanvasPx = usableWidth / canvas.width;
  const maxSlicePx = Math.floor(usableHeight / mmPerCanvasPx);

  const canvasBlocks = cssBlocks.map((b) => ({
    top: Math.max(0, Math.floor(b.top * scaleY)),
    bottom: Math.min(canvas.height, Math.ceil(b.bottom * scaleY)),
  }));

  const ranges = computePageSliceRanges(canvas.height, maxSlicePx, canvasBlocks);
  const pageCanvas = document.createElement('canvas');
  pageCanvas.width = canvas.width;
  const ctx = pageCanvas.getContext('2d');

  ranges.forEach(({ startY, endY }, pageIndex) => {
    const sliceHeight = endY - startY;
    pageCanvas.height = sliceHeight;
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pageCanvas.width, sliceHeight);
      ctx.drawImage(canvas, 0, startY, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
    }

    if (pageIndex > 0) pdf.addPage();
    pdf.addImage(
      pageCanvas.toDataURL('image/png'),
      'PNG',
      margin,
      margin,
      usableWidth,
      sliceHeight * mmPerCanvasPx,
      undefined,
      'FAST'
    );
  });

  return pdf.output('blob');
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
