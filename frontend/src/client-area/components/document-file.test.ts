import { describe, expect, it } from 'vitest';
import {
  MAX_DOCUMENT_BYTES,
  documentProblem,
  formatFileSize,
  readDocumentType,
  sniffDocument,
} from './document-file';

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37];

describe('document checks', () => {
  it('names a file by its first bytes, not its name', () => {
    expect(sniffDocument(new Uint8Array(JPEG))).toBe('image/jpeg');
    expect(sniffDocument(new Uint8Array(PNG))).toBe('image/png');
    expect(sniffDocument(new Uint8Array(PDF))).toBe('application/pdf');
    expect(sniffDocument(new Uint8Array([0x47, 0x49, 0x46, 0x38]))).toBeNull(); // GIF
    expect(sniffDocument(new Uint8Array([0xff, 0xd8]))).toBeNull(); // too short
  });

  it('reads the type from a blob', async () => {
    const blob = new Blob([new Uint8Array(PDF)], { type: 'image/png' });
    await expect(readDocumentType(blob)).resolves.toBe('application/pdf');
  });

  it('says what is wrong with a file before it is sent', () => {
    expect(documentProblem({ size: 0 }, 'image/png', true)).toMatch(/empty/);
    expect(documentProblem({ size: MAX_DOCUMENT_BYTES + 1 }, 'image/png', true)).toMatch(/10 MB/);
    expect(documentProblem({ size: 100 }, null, true)).toMatch(/JPEG, PNG or PDF/);
    expect(documentProblem({ size: 100 }, null, false)).toMatch(/JPEG or PNG/);
    expect(documentProblem({ size: 100 }, 'application/pdf', false)).toMatch(/photo/);
    expect(documentProblem({ size: 100 }, 'application/pdf', true)).toBeNull();
    expect(documentProblem({ size: MAX_DOCUMENT_BYTES }, 'image/jpeg', false)).toBeNull();
  });

  it('formats sizes', () => {
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(3.5 * 1024 * 1024)).toBe('3.5 MB');
  });
});
