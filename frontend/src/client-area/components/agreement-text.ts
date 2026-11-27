/**
 * An agreement's text is plain text with "## " headings. It is shown as
 * React text, never as HTML, so nothing in it can run.
 */
export type AgreementBlock =
  | { kind: 'template'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string };

export function agreementBlocks(text: string): AgreementBlock[] {
  const blocks: AgreementBlock[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('## ')) blocks.push({ kind: 'heading', text: line.slice(3).trim() });
    else if (blocks.length === 0 && /^TEMPLATE:/i.test(line))
      blocks.push({ kind: 'template', text: sentence(line.replace(/^TEMPLATE:\s*/i, '')) });
    else blocks.push({ kind: 'paragraph', text: line });
  }
  return blocks;
}

/** Saves a file the server sent, under the given name. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
