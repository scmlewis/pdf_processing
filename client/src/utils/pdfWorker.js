/**
 * Shared PDF.js configuration and memory-efficient canvas rendering helper
 */
import * as pdfjsLib from 'pdfjs-dist';

if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
}

/**
 * Render a PDFPageProxy to a JPEG Blob Object URL (much smaller memory footprint than PNG data URLs)
 */
export async function renderPageToObjectUrl(page, scale = 0.3, quality = 0.75) {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  canvas.height = viewport.height;
  canvas.width = viewport.width;

  await page.render({
    canvasContext: context,
    viewport,
  }).promise;

  const url = await new Promise((resolve) => {
    if (canvas.toBlob) {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(URL.createObjectURL(blob));
          } else {
            resolve(canvas.toDataURL('image/jpeg', quality));
          }
        },
        'image/jpeg',
        quality
      );
    } else {
      resolve(canvas.toDataURL('image/jpeg', quality));
    }
  });

  // Free canvas backing store immediately
  canvas.width = 0;
  canvas.height = 0;

  return {
    url,
    width: viewport.width,
    height: viewport.height,
  };
}

/**
 * Revoke an array of Object URLs safely
 */
export function revokeObjectUrls(urls) {
  for (const url of urls) {
    if (typeof url === 'string' && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }
}

export { pdfjsLib };
