import { describe, expect, it } from 'vitest';
import { agreementBlocks } from './agreement-text';

describe('agreementBlocks', () => {
  it('splits the text into the template note, headings and paragraphs', () => {
    const text = [
      'TEMPLATE: replace this text before going live.',
      '',
      '## Who we are',
      'XFIV runs this platform.',
      '<script>alert(1)</script>',
      '',
      '## Ending the agreement',
      'Either side may end it.',
    ].join('\n');
    expect(agreementBlocks(text)).toEqual([
      { kind: 'template', text: 'Replace this text before going live.' },
      { kind: 'heading', text: 'Who we are' },
      { kind: 'paragraph', text: 'XFIV runs this platform.' },
      // Kept as text: React shows it, never runs it.
      { kind: 'paragraph', text: '<script>alert(1)</script>' },
      { kind: 'heading', text: 'Ending the agreement' },
      { kind: 'paragraph', text: 'Either side may end it.' },
    ]);
  });

  it('treats a template line after the start as an ordinary paragraph', () => {
    expect(agreementBlocks('## Title\r\nTEMPLATE: not a note')).toEqual([
      { kind: 'heading', text: 'Title' },
      { kind: 'paragraph', text: 'TEMPLATE: not a note' },
    ]);
  });
});
