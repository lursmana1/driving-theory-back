// Georgian text -> text for the VOICE only. Gemini TTS misreads digits, sign numbers, Roman numerals and
// "/" in Georgian (e.g. „კმ/სთ“ was read as „პროცენტი“, „5.19“ as a wrong number), so every number,
// unit, sign number and Roman numeral is written out as Georgian words before the text goes to TTS.
// The on-screen text never changes. Same logic as the frontend `scripts/tiktok/lib/ka-speech.mjs`
// (TikTok voiceovers): keep both in sync. Spec: ka-speech.spec.ts.
//
//   kaSpeech(text)       -> spoken text
//   kaSpeechCheck(text)  -> { text, flags }  (flags = forms it could not convert safely: rephrase them)
//
// Idempotent: running it on its own output changes nothing, so it is safe at every TTS entry point.

const U = [
  '',
  'ერთი',
  'ორი',
  'სამი',
  'ოთხი',
  'ხუთი',
  'ექვსი',
  'შვიდი',
  'რვა',
  'ცხრა',
  'ათი',
  'თერთმეტი',
  'თორმეტი',
  'ცამეტი',
  'თოთხმეტი',
  'თხუთმეტი',
  'თექვსმეტი',
  'ჩვიდმეტი',
  'თვრამეტი',
  'ცხრამეტი',
];
const V: Record<number, string> = {
  1: 'ოც',
  2: 'ორმოც',
  3: 'სამოც',
  4: 'ოთხმოც',
};
const H = [
  '',
  'ას',
  'ორას',
  'სამას',
  'ოთხას',
  'ხუთას',
  'ექვსას',
  'შვიდას',
  'რვაას',
  'ცხრაას',
];

/** Cardinal: 75 -> სამოცდათხუთმეტი, 2026 -> ორი ათას ოცდაექვსი. */
export function numberToKa(input: number | string): string {
  const n = Number(input);
  if (!Number.isInteger(n) || n < 0) throw new Error(`numberToKa: ${n}`);
  if (n === 0) return 'ნული';
  if (n < 20) return U[n];
  if (n < 100) {
    const q = Math.floor(n / 20),
      r = n % 20;
    return r ? V[q] + 'და' + U[r] : V[q] + 'ი';
  }
  if (n < 1000) {
    const h = Math.floor(n / 100),
      r = n % 100;
    return r ? H[h] + ' ' + numberToKa(r) : H[h] + 'ი';
  }
  if (n < 1e6) {
    const t = Math.floor(n / 1000),
      r = n % 1000;
    const tw = t === 1 ? 'ათას' : numberToKa(t) + ' ათას';
    return r ? tw + ' ' + numberToKa(r) : tw + 'ი';
  }
  if (n < 1e9) {
    const m = Math.floor(n / 1e6),
      r = n % 1e6;
    const mw = numberToKa(m) + ' მილიონ';
    return r ? mw + ' ' + numberToKa(r) : mw + 'ი';
  }
  return String(n)
    .split('')
    .map((d) => numberToKa(+d))
    .join(' ');
}

/** Ordinal: 1 -> პირველი, 3 -> მესამე, 8 -> მერვე, 21 -> ოცდამეერთე, 100 -> მეასე. */
export function ordinalToKa(input: number | string, inner = false): string {
  const n = Number(input);
  if (n === 1 && !inner) return 'პირველი';
  if (n < 20) return 'მე' + U[n].replace(/[ია]$/, '') + 'ე';
  if (n < 100) {
    const q = Math.floor(n / 20),
      r = n % 20;
    return r ? V[q] + 'და' + ordinalToKa(r, true) : 'მე' + V[q] + 'ე';
  }
  if (n < 1000) {
    const h = Math.floor(n / 100),
      r = n % 100;
    return r ? H[h] + ' ' + ordinalToKa(r, true) : 'მე' + H[h] + 'ე';
  }
  if (n < 1e6) {
    const t = Math.floor(n / 1000),
      r = n % 1000;
    const tw = t === 1 ? 'ათას' : numberToKa(t) + ' ათას';
    return r ? tw + ' ' + ordinalToKa(r, true) : 'მე' + tw + 'ე';
  }
  return numberToKa(n);
}

/** Integer or decimal comma: 2,5 -> ორნახევარი, 0,5 -> ნახევარი, 0,3 -> ნული მთელი სამი მეათედი. */
function numToKa(n: string): string {
  const [a, b] = String(n).split(',');
  if (b === undefined) return numberToKa(a);
  if (b === '5')
    return a === '0' ? 'ნახევარი' : trunc(numberToKa(a)) + 'ნახევარი';
  return (
    numberToKa(a) +
    ' მთელი ' +
    numberToKa(b) +
    (b.length === 1 ? ' მეათედი' : ' მეასედი')
  );
}

const trunc = (s: string): string => (s.endsWith('ი') ? s.slice(0, -1) : s); // a numeral before a noun in a case: ხუთ მეტრზე

// Case endings the converter knows, longest first (so იანი wins over ია, მდეა over მდე).
const SFX = 'იანი|მდეა|ზეა|შია|სა|ის|ს|ზე|ში|დან|მდე|ით|ია|თან|ჯერ';

/** Case ending on a number word or a noun ending in ი/ა: ხუთი+ზე -> ხუთზე, ოთხმოცი+ს -> ოთხმოცს, რვა+ის -> რვის. */
function suf(word: string, sx: string): string | null {
  if (/^(მდე|ზე|ში)ა$/.test(sx)) {
    const r = suf(word, sx.slice(0, -1));
    return r && r + 'ა';
  }
  if (sx === 'სა') {
    const r = suf(word, 'ს');
    return r && r + 'ა';
  }
  const i = word.endsWith('ი'),
    a = word.endsWith('ა'),
    st = word.slice(0, -1);
  let r: string;
  switch (sx) {
    case 'ის':
    case 'ით':
    case 'იანი':
      r = (i || a ? st : word) + sx;
      break;
    case 'ს':
    case 'ზე':
    case 'ში':
    case 'თან':
    case 'ჯერ':
      r = (i ? st : word) + sx;
      break;
    case 'დან':
      r = (a ? st + 'ი' : word) + 'დან';
      break;
    case 'მდე':
      r = (i ? st + 'ა' : word) + 'მდე';
      break;
    case 'ია':
      r = i ? st + 'ია' : word + 'ა';
      break;
    default:
      return null;
  }
  return /ნახევარი$/.test(word) ? r.replace(/ნახევარ(?=[იაე])/, 'ნახევრ') : r; // ნახევრის, სამნახევრიდან
}

/** Case ending on an ordinal (ends in ე, or პირველი): მესამე+ის -> მესამის, მესამე+ში -> მესამეში. */
function ordSuf(word: string, sx?: string): string | null {
  if (!sx) return word;
  const e = word.endsWith('ე'),
    st = word.slice(0, -1);
  switch (sx) {
    case 'ის':
    case 'ით':
      return st + sx;
    case 'ს':
    case 'ში':
    case 'ზე':
    case 'დან':
    case 'მდე':
      return (e ? word : st) + sx;
    case 'სა':
      return (e ? word : st) + 'სა';
    default:
      return null;
  }
}

// Units. `pre` is an adjective (drops ი before most endings), the ending goes on `head`, `tail` stays as is.
type Unit = { head: string; pre?: string; tail?: string; bare?: boolean };
const UNITS: Record<string, Unit> = {
  'კმ/სთ': { head: 'კილომეტრი', tail: 'საათში', bare: true },
  'მ³/სთ': { pre: 'კუბური', head: 'მეტრი', tail: 'საათში', bare: true },
  'ნ/სმ²': { head: 'ნიუტონი', tail: 'კვადრატულ სანტიმეტრზე', bare: true },
  'მ/წმ': { head: 'მეტრი', tail: 'წამში', bare: true },
  'სმ²': { pre: 'კვადრატული', head: 'სანტიმეტრი' },
  'მ²': { pre: 'კვადრატული', head: 'მეტრი' },
  'მ³': { pre: 'კუბური', head: 'მეტრი' },
  კმ: { head: 'კილომეტრი' },
  კგ: { head: 'კილოგრამი' },
  სმ: { head: 'სანტიმეტრი' },
  მმ: { head: 'მილიმეტრი' },
  მ: { head: 'მეტრი' },
  ტ: { head: 'ტონა' },
  t: { head: 'ტონა' },
  წთ: { head: 'წუთი' },
  სთ: { head: 'საათი' },
  წმ: { head: 'წამი' },
  '%': { head: 'პროცენტი' },
  '°': { head: 'გრადუსი' },
};
const esc = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\/]/g, (c) =>
    c === '/' ? '\\s*\\/\\s*' : '\\' + c,
  );
const UNIT_RE = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .map(esc)
  .join('|');
const unitOf = (raw: string): Unit => UNITS[raw.replace(/\s+/g, '')];
const NUM = '\\d+(?:,\\d{1,2})?';
const END = '(?![ა-ჰA-Za-z\\d])';

/** „40 კმ/სთ-ზე“ -> „ორმოც კილომეტრზე საათში“. num may be '' (bare unit). */
function unitPhrase(num: string, u: Unit, sx?: string): string | null {
  if (sx === 'იანი') {
    // 40 კმ/სთ-იანი ზღვარი -> „ორმოცი კილომეტრი საათში ზღვარი“; 5 მ-იანი -> „ხუთმეტრიანი“
    if (u.tail || u.pre)
      return [num, u.pre, u.head, u.tail].filter(Boolean).join(' ');
    return (num ? trunc(num) : '') + suf(u.head, 'იანი');
  }
  const keep = !sx || ['ის', 'ით', 'ია', 'დან'].includes(sx);
  const head = sx ? suf(u.head, sx) : u.head;
  if (!head) return null;
  return [
    num && (keep ? num : trunc(num)),
    u.pre && (keep ? u.pre : trunc(u.pre)),
    head,
    u.tail,
  ]
    .filter(Boolean)
    .join(' ');
}

const signNo = (s: string): string =>
  s
    .split('.')
    .map((p) => numberToKa(p))
    .join(' წერტილი ');
const sufLast = (phrase: string, sx: string): string | null => {
  const p = phrase.split(' ');
  const last = suf(p.pop() as string, sx);
  return last && [...p, last].join(' ');
};
const ROM: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
  VI: 6,
  VII: 7,
  VIII: 8,
};
const LATIN: Record<string, string> = {
  A: 'ა',
  B: 'ბე',
  C: 'ცე',
  D: 'დე',
  E: 'ე',
  T: 'ტე',
  M: 'ემ',
  S: 'ეს',
};

export function kaSpeechCheck(input: string | null | undefined): {
  text: string;
  flags: string[];
} {
  const flags: string[] = [];
  const rx = (src: string) => new RegExp(src, 'g');
  let s = String(input ?? '')
    .replace(/<[^>]*>/g, '') // never speak HTML tags
    .replace(/^\s*გამარჯობა[!.,:;]?\s*/, '');

  // clock times: 19:00-დან -> ცხრამეტიდან, 7:30 -> შვიდი ოცდაათი
  s = s.replace(
    rx(`(?<![\\d.,])(\\d{1,2}):(\\d{2})(?:[-–](${SFX}))?(?!\\d)`),
    (m: string, h: string, mm: string, sx?: string) => {
      const W = numberToKa(h) + (+mm ? ' ' + numberToKa(mm) : '');
      return sx ? sufLast(W, sx) || W : W;
    },
  );
  // sizes: 400x400 მმ, 6x4 -> ოთხასი ოთხასზე მილიმეტრი, ექვსი ოთხზე
  s = s.replace(
    rx(`(\\d+)\\s*[x×х]\\s*(\\d+)(?:\\s*(${UNIT_RE})${END})?`),
    (m: string, a: string, b: string, raw?: string) =>
      numberToKa(a) +
      ' ' +
      suf(numberToKa(b), 'ზე') +
      (raw ? ' ' + unitOf(raw).head : ''),
  );
  // 3+ -> სამი და მეტი
  s = s.replace(
    /(\d+)\+/g,
    (m: string, n: string) => numberToKa(n) + ' და მეტი',
  );
  // ranges with a unit: 150-300 მ, 6-9 კმ/სთ, 10-40%-ით -> ას ორმოცდაათიდან სამას მეტრამდე
  s = s.replace(
    rx(`(${NUM})\\s*[–—-]\\s*(${NUM})\\s*(${UNIT_RE})(?:[-–](${SFX}))?${END}`),
    (m: string, a: string, b: string, raw: string, sx?: string) =>
      suf(numToKa(a), 'დან') +
      ' ' +
      unitPhrase(numToKa(b), unitOf(raw), sx && /ა$/.test(sx) ? 'მდეა' : 'მდე'),
  );
  // number + unit (+ ending): 60 კმ/სთ-ს, 40 სმ-ზე, 3500 კგ-ს, 2,5 მ, 5t, 10%-ით; and a bare „კმ/სთ“
  s = s.replace(
    rx(`(?:(${NUM})\\s*)?(${UNIT_RE})(?:[-–](${SFX}))?${END}`),
    (m: string, n: string | undefined, raw: string, sx?: string) => {
      const u = unitOf(raw);
      if (!n && !u.bare) return m;
      const r = unitPhrase(n ? numToKa(n) : '', u, sx);
      if (!r) {
        flags.push(m);
        return unitPhrase(n ? numToKa(n) : '', u) as string;
      }
      return r;
    },
  );
  s = s.replace(/№\s*/g, 'ნომერი ');
  // other slashes: „მოხვევა/მობრუნება“ -> „მოხვევა ან მობრუნება“ (never „პროცენტი“)
  s = s.replace(/([ა-ჰA-Za-z\d»“"])\s*\/\s*(?=[ა-ჰA-Za-z\d„«"])/g, '$1 ან ');
  // list markers: „1) …“ -> „პირველი, …“
  s = s.replace(
    /(^|\n|[:.;!?]\s+)(\d{1,2})[.)]\s+(?=[ა-ჰ„«"])/g,
    (m: string, pre: string, n: string) => pre + ordinalToKa(n) + ', ',
  );
  // ordinals: მე-3(-ს), 1-ლი / 1-ელი, 20-ე
  s = s.replace(
    /მე-(\d+)(?:-?(ის|სა|ს|ზე|ში|ით|დან|მდე))?/g,
    (m: string, n: string, sx?: string) => {
      const r = ordSuf(ordinalToKa(n), sx);
      if (r) return r;
      flags.push(m);
      return ordinalToKa(n);
    },
  );
  s = s.replace(
    /(\d+)-(?:ე)?ლ(ი|ის|ს|ით|ში|ზე)(?![ა-ჰ])/g,
    (m: string, n: string, sx: string) =>
      ordSuf(ordinalToKa(n), sx === 'ი' ? '' : sx) || ordinalToKa(n),
  );
  s = s.replace(/(\d+)-ე(?![ა-ჰ])/g, (m: string, n: string) => ordinalToKa(n));
  // compound adjectives: 5-მეტრიანი, 12-ტონიანი, 3-წლიან -> ხუთმეტრიანი, თორმეტტონიანი, სამწლიან
  s = s.replace(
    /(\d+)[-–]([ა-ჰ]+იან[ა-ჰ]*)/g,
    (m: string, n: string, w: string) => trunc(numberToKa(n)) + w,
  );
  // licence categories: B1, C1E, D1E, BE, AM, „B“ -> ბე ერთი, ცე ერთი ე …
  s = s.replace(
    /(?<![A-Za-z])(AM|A[12]?|[BCD]1?E?|T[mb]?)(?![A-Za-z\d])/g,
    (m: string) =>
      m
        .split('')
        .map((c) =>
          /\d/.test(c)
            ? numberToKa(c)
            : c === 'm'
              ? 'ემ'
              : c === 'b'
                ? 'ბე'
                : LATIN[c],
        )
        .join(' '),
  );
  // sign ranges: 1.4.1–1.4.6 -> … ერთიდან … ექვსამდე
  s = s.replace(
    /(\d+(?:\.\d+)+)\s*[–—-]\s*(\d+(?:\.\d+)+)/g,
    (m: string, a: string, b: string) =>
      `${sufLast(signNo(a), 'დან')} ${sufLast(signNo(b), 'მდე')}`,
  );
  // sign / clause numbers a.b(.c)(-ending): 5.19, 3.20-ის
  s = s.replace(
    rx(`(\\d+(?:\\.\\d+)+)(?:[-–](${SFX}))?`),
    (m: string, n: string, sx?: string) => {
      const W = signNo(n);
      if (!sx) return W;
      const r = sufLast(W, sx);
      if (r) return r;
      flags.push(m);
      return W;
    },
  );
  // plain ranges: 3–5, 80-100 -> სამიდან ხუთამდე
  s = s.replace(
    rx(`(?<![\\d.,])(${NUM})\\s*[–—-]\\s*(${NUM})(?![\\d.,]|[-–][ა-ჰ])`),
    (m: string, a: string, b: string) =>
      `${suf(numToKa(a), 'დან')} ${suf(numToKa(b), 'მდე')}`,
  );
  // Roman numerals standing alone (answer numbers): II-ს -> მეორეს
  s = s.replace(
    /(^|[\s(„«"—–-])(VIII|VII|VI|IV|V|III|II|I)(?:-(ს|სა|ში|ზე|ის|ით|ია))?(?=[\s.,;:!?)“»"—–]|$)/g,
    (m: string, pre: string, r: string, sx?: string) => {
      const o = ordinalToKa(ROM[r]);
      if (!sx) return pre + o;
      if (sx === 'ია')
        return pre + (o.endsWith('ი') ? o.slice(0, -1) + 'ია' : o + 'ა');
      return pre + (ordSuf(o, sx) || o);
    },
  );
  // any number left, with an optional case ending: 80-ს, 9-სა, 3,5–დან
  s = s.replace(
    rx(`(${NUM})(?:[-–]([ა-ჰ]+))?`),
    (m: string, n: string, sx?: string) => {
      const W = numToKa(n);
      if (!sx) return W;
      const r = suf(W, sx);
      if (r) return r;
      flags.push(m);
      return W + sx;
    },
  );
  // an ending left on a converted word: „ბე ერთი“-ს -> „ბე ერთს“, დე ერთი-ის -> დე ერთის
  s = s.replace(
    /([ა-ჰ]+)([“»"]?)[-–](ის|სა|ს|ზე|ში|დან|მდე|ით|ია)(?![ა-ჰ])/g,
    (m: string, w: string, q: string, sx: string) => {
      const r = suf(w, sx);
      return r ? r + q : m;
    },
  );
  if (/\d/.test(s))
    flags.push('LEFT: ' + (s.match(/\S*\d\S*/g) as string[]).join(', '));
  s = s
    .replace(/\s*\(\s*/g, ', ')
    .replace(/\s*\)/g, ',')
    .replace(/,\s*([,.!?:;])/g, '$1')
    .replace(/^, /, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
  return { text: s, flags };
}

export const kaSpeech = (text: string | null | undefined): string =>
  kaSpeechCheck(text).text;
