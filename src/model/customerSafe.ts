// What a customer-facing document says, checked as text: not just which fields went in, but the words,
// numbers and markup that come out (the HTML, its attributes and comments, embedded SVG drawings, and
// whatever the owner typed into notes, names and captions). Anything that reads like an internal cost,
// margin, labor standard or rate, manufacturing detail, supplier, or administrative detail (connector
// addresses, keys, account ids, storage paths) is reported, with a little of the text around it, so the
// owner can see it and fix it before the document leaves. Embedded pictures (data URLs) are skipped:
// they're pictures, re-encoded without their metadata before they're embedded.

const RULES: { what: string; re: RegExp }[] = [
  { what: 'a cost or margin', re: /\b(margins?(?!\s*[:-])|mark-?ups?|overhead|profit|our cost|cost price|unit cost|materials? cost|labou?r cost|wholesale|cogs|break-?even)\b/gi },
  { what: 'a labor standard, rate or hours', re: /\b(labou?r (hours?|rates?|standards?|minutes)|shop (hours?|rates?|time)|hours? (of|in the) (shop|labou?r)|standard hours|hourly rate|burden rate)\b|\$\s?\d[\d,.]*\s*\/\s*(hr|hour|h|min)\b|\b\d+(\.\d+)?\s*(man-?hours?|labor-?hours?)\b/gi },
  { what: 'manufacturing detail', re: /\b(cnc|tool ?paths?|g-?code|nest(ing|ed)?|sheet yield|cut ?lists?|board ?feet|feeds? and speeds|spindle|router bits?|dxf|machine time|parts list)\b/gi },
  { what: 'a supplier', re: /\b(eagle|woodworker express|brosco|next day|richelieu|blum order|hafele order)\b/gi },
  { what: 'administrative detail', re: /\b[a-f0-9]{40}\b|workers\.dev|shop[_ ]?key|bearer\s+[a-z0-9]|api[_ -]?key|client[_ ]secret|realm ?id|quickbooks (id|item)|dropbox\.com|\/apps\/|job[_ ]?id|internal only|do not share|not for the client|owner note/gi },
];

/** Text to check: the markup without embedded pictures; comments, attributes and SVG text all count. */
const unescape = (t: string) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, '&');
const scannable = (html: string) => unescape(unescape(html)).replace(/\sstyle=("[^"]*"|'[^']*')/gi, ' ').replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi, 'data:…').replace(/<style[\s\S]*?<\/style>/gi, ' ');

export interface Finding { what: string; text: string }
/** Everything in a customer-facing document that looks internal (empty: nothing found). */
export function customerFindings(doc: string): Finding[] {
  const t = scannable(doc);
  const out: Finding[] = [];
  for (const r of RULES) for (const m of t.matchAll(r.re)) {
    const at = m.index ?? 0;
    const text = t.slice(Math.max(0, at - 30), at + m[0].length + 30).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!out.some((f) => f.what === r.what && f.text === text)) out.push({ what: r.what, text });
  }
  return out;
}

/** Said plainly, for a confirmation. */
export const findingsText = (list: Finding[]) => list.slice(0, 6).map((f) => `${f.what}: “…${f.text}…”`).join('\n') + (list.length > 6 ? `\n…and ${list.length - 6} more` : '');

/** Pictures in a document that aren't embedded (it wouldn't stand alone offline). */
export const externalRefs = (doc: string) => { const html = unescape(unescape(doc)).replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1</script>"); return [...html.matchAll(/\b(?:src|href|xlink:href)\s*=\s*["']?(?!data:|#|mailto:|tel:)([^"'\s>]+)/gi)].map((m) => m[1]).concat([...html.matchAll(/url\(\s*["']?(?!data:|#)([^"')]+)/gi)].map((m) => m[1]), [...html.matchAll(/@import\s+["']?([^"';]+)/gi)].map((m) => m[1])); };

/** Metadata a picture carries (EXIF, XMP, PNG text): what it would say beyond the picture. */
export function imageMetadata(dataUrl: string): string[] {
  const b64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(b64);
  const found: string[] = [];
  if (bin.startsWith('\xff\xd8')) {
    // JPEG segments up to the image data
    for (let i = 2; i < bin.length - 4 && bin.charCodeAt(i) === 0xff;) {
      const mk = bin.charCodeAt(i + 1);
      if (mk === 0xda) break;
      const len = (bin.charCodeAt(i + 2) << 8) | bin.charCodeAt(i + 3);
      const head = bin.slice(i + 4, i + 4 + 30);
      if (mk === 0xe1) found.push(head.startsWith('Exif') ? 'EXIF' : head.includes('xmp') ? 'XMP' : 'APP1');
      if (mk === 0xfe) found.push('comment');
      if (mk >= 0xe2 && mk <= 0xef && !head.startsWith('ICC_PROFILE')) found.push(`APP${mk - 0xe0}`);
      i += 2 + len;
    }
  } else if (bin.startsWith('\x89PNG')) {
    for (let i = 8; i < bin.length - 8;) {
      const len = ((bin.charCodeAt(i) << 24) | (bin.charCodeAt(i + 1) << 16) | (bin.charCodeAt(i + 2) << 8) | bin.charCodeAt(i + 3)) >>> 0;
      const type = bin.slice(i + 4, i + 8);
      if (/^(tEXt|zTXt|iTXt|eXIf|tIME)$/.test(type)) found.push(type);
      if (type === 'IEND') break;
      i += 12 + len;
    }
  }
  return found;
}
