/**
 * Shared client API, download, and settings helpers
 */

export const DEFAULT_SETTINGS = {
  defaultCompression: 'medium',
  autoDownload: true,
  notificationsEnabled: true,
  darkModeAuto: true,
};

/**
 * Safely read persisted app settings from localStorage
 */
export function getAppSettings() {
  try {
    const raw = localStorage.getItem('pdfProcessorSettings');
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Extract a human-readable error message from an Axios error,
 * including when responseType is 'blob' (where error JSON arrives as a Blob).
 */
export async function extractApiError(err, fallback = 'An error occurred while processing the PDF') {
  const data = err?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      return parsed.error || parsed.message || fallback;
    } catch {
      return fallback;
    }
  }
  if (data && typeof data === 'object') {
    return data.error || data.message || fallback;
  }
  return err?.message || fallback;
}

/**
 * Trigger a browser download for a Blob and clean up the Object URL
 */
export function downloadBlob(blob, filename) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

/**
 * Build Axios progress callbacks (0-60% upload, 60-95% download)
 */
export function createProgressConfig(setProgress) {
  return {
    onUploadProgress: (progressEvent) => {
      if (progressEvent.total) {
        const pct = Math.round((progressEvent.loaded / progressEvent.total) * 60);
        setProgress(Math.min(pct, 60));
      }
    },
    onDownloadProgress: (progressEvent) => {
      if (progressEvent.total) {
        const pct = 60 + Math.round((progressEvent.loaded / progressEvent.total) * 35);
        setProgress(Math.min(pct, 95));
      } else {
        setProgress((prev) => (prev < 80 ? 80 : prev));
      }
    },
  };
}
