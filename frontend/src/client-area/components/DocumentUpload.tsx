import { useEffect, useId, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FileText, Upload } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import { Button } from '@/components/ui/primitives';
import type { KycDocument, KycDocumentKind } from '../api';
import { useClientAreaApi } from '../hooks';
import { t } from '../i18n';
import { ErrorNotice } from './ui';
import { documentProblem, formatFileSize, readDocumentType } from './document-file';

/**
 * One verification document: pick a file, it is checked and uploaded at
 * once, and the step's form keeps the ID the server returns. A photo shows
 * as a preview from the file itself, so nothing is read back from the server.
 */
export function DocumentUpload({
  kind,
  label,
  hint,
  pdfAllowed,
  value,
  onChange,
}: {
  kind: KycDocumentKind;
  label: string;
  hint?: string;
  pdfAllowed: boolean;
  value: KycDocument | null;
  onChange: (doc: KycDocument | null) => void;
}) {
  const api = useClientAreaApi();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  const upload = useMutation({
    mutationFn: (file: File) => api.uploadKycDocument(kind, file, file.name),
    onSuccess: (doc) => onChange(doc),
  });

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    upload.reset();
    const type = await readDocumentType(file);
    const why = documentProblem(file, type, pdfAllowed);
    if (why) {
      setProblem(why);
      return;
    }
    onChange(null);
    setPreview(type === 'application/pdf' ? null : URL.createObjectURL(file));
    upload.mutate(file);
  };

  const accept = pdfAllowed ? 'image/jpeg,image/png,application/pdf' : 'image/jpeg,image/png';

  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-xs text-text-secondary">
        {label}
      </label>
      <div
        className={cn(
          'flex items-center gap-3 rounded border border-dashed p-3',
          value ? 'border-[var(--positive)]' : 'border-[var(--border-strong)]',
        )}
      >
        <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded bg-[var(--surface-raised)]">
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : value ? (
            <FileText className="h-6 w-6 text-text-secondary" aria-hidden />
          ) : (
            <Upload className="h-5 w-5 text-text-muted" aria-hidden />
          )}
        </span>
        <div className="min-w-0 flex-1 text-sm">
          {upload.isPending ? (
            <span className="text-text-secondary">{t('Uploading…')}</span>
          ) : value ? (
            <>
              <bdi className="block truncate font-medium">{value.fileName || t(value.label)}</bdi>
              <span className="text-xs text-text-muted">
                {t('{size} · uploaded', { size: formatFileSize(value.size) })}
              </span>
            </>
          ) : (
            <span className="text-text-secondary">
              {hint ??
                (pdfAllowed ? t('JPEG, PNG or PDF, up to 10 MB') : t('JPEG or PNG, up to 10 MB'))}
            </span>
          )}
        </div>
        <input
          ref={input}
          id={inputId}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        <Button
          type="button"
          size="md"
          onClick={() => input.current?.click()}
          disabled={upload.isPending}
        >
          {value ? t('Replace') : t('Choose file')}
        </Button>
      </div>
      {problem && (
        <p role="alert" className="mt-1 text-xs text-[var(--negative)]">
          {problem}
        </p>
      )}
      {upload.isError && <ErrorNotice error={upload.error} className="mt-2" />}
    </div>
  );
}
