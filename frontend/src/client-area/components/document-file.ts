import { TradingError } from '@/domain/common/errors';
import { t } from '../i18n';

/**
 * Checks on a verification document before it is sent. The server decides
 * (it reads the first bytes, as these do); checking here only spares the
 * client a wasted upload and says what is wrong in plain words.
 */

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export type DocumentType = 'image/jpeg' | 'image/png' | 'application/pdf';

/** The type a file's first bytes show, whatever its name says. */
export function sniffDocument(head: Uint8Array): DocumentType | null {
  const starts = (sig: number[]) => sig.every((b, i) => head[i] === b);
  if (starts([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf';
  return null;
}

/** Why the file cannot be sent, in the client's language, or null when it can. */
export function documentProblem(
  file: { size: number },
  type: DocumentType | null,
  pdfAllowed: boolean,
): string | null {
  if (file.size === 0) return t('The file is empty.');
  if (file.size > MAX_DOCUMENT_BYTES) return t('The file is larger than 10 MB.');
  if (type === null) {
    return pdfAllowed ? t('Send a JPEG, PNG or PDF file.') : t('Send a JPEG or PNG photo.');
  }
  if (type === 'application/pdf' && !pdfAllowed) {
    return t('This one must be a photo (JPEG or PNG).');
  }
  return null;
}

export async function readDocumentType(file: Blob): Promise<DocumentType | null> {
  return sniffDocument(new Uint8Array(await readHead(file.slice(0, 8))));
}

function readHead(part: Blob): Promise<ArrayBuffer> {
  if (typeof part.arrayBuffer === 'function') return part.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsArrayBuffer(part);
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The error shown when the browser keeps a new tab from opening. The message
 * stays English here; errorMessage() translates it where it is shown.
 */
export function popupBlocked(what: 'statement' | 'document'): TradingError {
  return new TradingError({
    kind: 'validation',
    code: 'popup_blocked',
    message:
      what === 'statement'
        ? 'Allow pop-ups for this site to view the statement.'
        : 'Allow pop-ups for this site to view the document.',
  });
}
