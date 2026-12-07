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

/**
 * Browser-native A4 PDF generator for static hosting (e.g. GitHub Pages)
 * when the local Playwright server is not running.
 */
export async function generateBrowserPdfBlob(element: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ]);

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#FFFFFF',
    logging: false,
    onclone: (clonedDoc, clonedElement) => {
      const style = clonedDoc.createElement('style');
      style.textContent = `
        *, *::before, *::after {
          animation: none !important;
          animation-timeline: auto !important;
          transition: none !important;
        }
        .sd-page-enter,
        .sd-scroll-reveal,
        .print-sheet {
          opacity: 1 !important;
          transform: none !important;
        }
      `;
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
      clonedElement.querySelectorAll<HTMLElement>('.sd-page-enter, .sd-scroll-reveal').forEach((node) => {
        node.style.opacity = '1';
        node.style.transform = 'none';
        node.style.animation = 'none';
      });
    },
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

  const imgWidth = usableWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/png');

  let heightLeft = imgHeight;
  let position = margin;

  pdf.addImage(imgData, 'PNG', margin, position, imgWidth, imgHeight, undefined, 'FAST');
  heightLeft -= usableHeight;

  while (heightLeft > 2) {
    position = margin - (imgHeight - heightLeft);
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', margin, position, imgWidth, imgHeight, undefined, 'FAST');
    heightLeft -= usableHeight;
  }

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
