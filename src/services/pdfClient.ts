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

interface CanvasBlock {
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
      box-shadow: none !important;
      background-color: #FFFFFF !important;
      color: #131D1A !important;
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

function computePageSliceRanges(
  canvasHeight: number,
  maxSlicePx: number,
  blocks: CanvasBlock[]
): Array<{ startY: number; endY: number }> {
  const ranges: Array<{ startY: number; endY: number }> = [];
  let cursorY = 0;

  while (cursorY < canvasHeight - 2) {
    let sliceEnd = Math.min(canvasHeight, cursorY + maxSlicePx);

    if (sliceEnd < canvasHeight) {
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
 * Forces light print contrast and splits pages strictly between atomic blocks
 * so rows, cards, and headings are never cut across page boundaries.
 */
export async function generateBrowserPdfBlob(element: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const rootRect = element.getBoundingClientRect();
  const cssBlocks = collectAtomicBlocks(element, rootRect);

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#FFFFFF',
    logging: false,
    onclone: applyPrintCloneStyles,
  });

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

  const scaleY = rootRect.height > 0 ? canvas.height / rootRect.height : 2;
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
