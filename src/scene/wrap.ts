/** Split `s` into lines no wider than `maxW`, breaking at word boundaries (Intl.Segmenter: Latin words, CJK words), or per character for a single overlong word. */
export function wrapLines(s: string, maxW: number, width: (t: string) => number): string[] {
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(s)].map(x => x.segment)
    : s.split(/(?<=\s)/);
  const lines: string[] = [];
  let cur = '';
  const push = () => { if (cur.trim()) lines.push(cur.trim()); cur = ''; };
  for (const part of seg) {
    if (width(cur + part) <= maxW) { cur += part; continue; }
    push();
    if (width(part) <= maxW) { cur = part; continue; }
    for (const ch of part) { if (width(cur + ch) > maxW) push(); cur += ch; }
  }
  push();
  return lines;
}

export const hasCJK = (s: string) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(s);
