import crypto from 'crypto';

export interface ExtractedPdfResult {
  pageCount: number;
  pages: { pageNumber: number; text: string }[];
  fullText: string;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function extractPdfPages(buffer: Buffer): Promise<ExtractedPdfResult> {
  try {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      verbosity: 0,
    });
    const pdf = await loadingTask.promise;
    const pages: { pageNumber: number; text: string }[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const strings = textContent.items
        .map((item: any) => ('str' in item ? item.str : ''))
        .filter(Boolean);
      const pageText = strings.join(' ').replace(/\s+/g, ' ').trim();
      pages.push({ pageNumber: pageNum, text: pageText });
    }

    const fullText = pages
      .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
      .join('\n\n')
      .trim();

    return {
      pageCount: pdf.numPages,
      pages,
      fullText,
    };
  } catch (err) {
    console.warn('PDF.js text extraction fallback triggered:', err);
    return {
      pageCount: 1,
      pages: [{ pageNumber: 1, text: '' }],
      fullText: '',
    };
  }
}
