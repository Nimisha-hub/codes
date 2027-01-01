/**
 * Where the photo and scan reader (Tesseract) loads its own files from.
 *
 * In the browser: this site (/ocr/ and /eng.traineddata), not the package's default
 * (cdn.jsdelivr.net), which a hospital network may block. vite.config.ts copies /ocr/ from
 * node_modules, so the files always match the installed version.
 * In Node (the test scripts): the package's own defaults.
 */
const base = typeof window === 'undefined' ? undefined : new URL(import.meta.env?.BASE_URL ?? '/', window.location.origin).href;

export const OCR_FILES: { workerPath?: string; corePath?: string; langPath?: string; gzip?: boolean } = base
  ? { workerPath: `${base}ocr/worker.min.js`, corePath: `${base}ocr`, langPath: base.replace(/\/$/, ''), gzip: false }
  : {};
