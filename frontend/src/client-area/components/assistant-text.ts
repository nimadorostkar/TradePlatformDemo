import { pageOfPath, type RouteName } from '../router';

export type AssistantPart = { text: string; page?: RouteName };

// A path at the start of the text or after a space or an opening bracket or
// quote, ending at a space, punctuation or the end.
const PATH = /(^|[\s("'])(\/[a-z][a-z-]*(?:\/[a-z][a-z-]*)?)(?=$|[\s.,;:!?)"'])/g;

/**
 * An answer from the assistant as text and links: the client-area pages it
 * names by path ("/payments/withdrawal") become links; any other path stays
 * text.
 */
export function assistantParts(text: string): AssistantPart[] {
  const parts: AssistantPart[] = [];
  let last = 0;
  for (const match of text.matchAll(PATH)) {
    const [, lead = '', path = ''] = match;
    const page = pageOfPath(path);
    if (!page) continue;
    const start = (match.index ?? 0) + lead.length;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: path, page });
    last = start + path.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
