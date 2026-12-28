/*
 * Read aloud: English words to Kokoro's sounds (Misaki phonemes), with no eSpeak and no GPL code.
 *
 * Ported to TypeScript from HeadTTS's English module (modules/language.mjs + modules/language-en-us.mjs,
 * @met4citizen/headtts 1.4.0, https://github.com/met4citizen/HeadTTS). Drift's changes: one class, no visemes or
 * subtitles, the dictionary is handed in as text, a few symbols (%, &, +, $, °) said as words, and the result kept
 * to the sounds Kokoro knows (`KOKORO`). Words are looked up in the CMU Pronouncing Dictionary (simplified BSD,
 * header kept inside en-us.txt.gz); unknown words go through letter-to-sound rules adapted from NRL Report 7948 (1976).
 *
 * MIT License
 *
 * Copyright (c) 2025 Mika Suominen
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
// Pure: imports nothing, so `npm run test:read` runs it in Node.

/** Every sound and mark Kokoro's tokenizer has (HeadTTS's Misaki table); anything else is dropped. */
const KOKORO = new Set([...';:,.!?—…"()“” \u0303ʣʥʦʨᵝꭧAIOQSTWYᵊabcdefhijklmnopqrstuvwxyzɑɐɒæβɔɕçɖðʤəɚɛɜɟɡɥɨɪʝɯɰŋɳɲɴøɸθœɹɾɻʁɽʂʃʈʧʊʋʌɣɤχʎʒʔˈˌːʰʲ↓→↗↘ᵻ']);

const WHITE = /\s/;

const LETTERS: Record<string, string> = {
  A: 'A', B: 'B', C: 'C', D: 'D', E: 'E', F: 'F', G: 'G', H: 'H', I: 'I', J: 'J', K: 'K', L: 'L', M: 'M', N: 'N',
  O: 'O', P: 'P', Q: 'Q', R: 'R', S: 'S', T: 'T', U: 'U', V: 'V', W: 'W', X: 'X', Y: 'Y', Z: 'Z', 'ß': 'SS', 'Ø': 'O',
  'Æ': 'AE', 'Œ': 'OE', 'Ð': 'D', 'Þ': 'TH', 'Ł': 'L',
};
const PUNCT: Record<string, string> = {
  ';': ';', ':': ':', ',': ',', '.': '.', '!': '!', '?': '?', '¡': '!', '¿': '?', '—': '—', '"': '"', '…': '…', '«': '"',
  '»': '"', '“': '"', '”': '"', '(': '(', ')': ')', '{': '(', '}': ')', '[': '(', ']': ')', ' ': ' ', '-': '-', "'": "'",
};
const PUNCT_MID: Record<string, string> = { '-': '-', "'": "'", '.': '.', ',': ',' };
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

// English words to phonemes, letter-to-sound rules adapted from NRL Report 7948, "Automatic Translation of English
// Text to Phonetics by Means of Letter-to-Sound Rules" (1976) by Honey Sue Elovitz, Rodney W. Johnson, Astrid McHugh
// and John E. Shore.
const RULES: Record<string, string[]> = {
  A: [
    '[A] =AX', ' [ARE] =AA R', ' [AR]O=AX R', '[AR]#=EH R', ' ^[AS]#=EY S', '[A]WA=AX', '[AW]=AO', ' :[ANY]=EH N IY',
    '[A]^+#=EY', '#:[ALLY]=AX L IY', ' [AL]#=AX L', '[AGAIN]=AX G EH N', '#:[AG]E=IH JH', '[A]^+:#=AE', ':[A]^+ =EY', '[A]^%=EY',
    ' [ARR]=AX R', '[ARR]=AE R', ' :[AR] =AA R', '[AR] =ER', '[AR]=AA R', '[AIR]=EH R', '[AI]=EY', '[AY]=EY', '[AU]=AO',
    '#:[AL] =AX L', '#:[ALS] =AX L Z', '[ALK]=AO K', '[AL]^=AO L', ' :[ABLE]=EY B AX L', '[ABLE]=AX B AX L', '[ANG]+=EY N JH', '[A]=AE',
  ],
  B: [' [BE]^#=B IH1', '[BEING]=B IH', ' [BOTH] =B OW1 TH', ' [BUS]#=B IH1 Z', '[BUIL]=B IH L', '[B]=B'],
  C: [' [CH]^=K', '^E[CH]=K', '[CH]=CH', ' S[CI]#=S AY1', '[CI]A=SH', '[CI]O=SH', '[CI]EN=SH', '[C]+=S', '[CK]=K', '[COM]%=K AH M', '[C]=K'],
  D: [
    '#:[DED] =D IH D', '.E[D] =D', '#^:E[D] =T', ' [DE]^#=D IH1', ' [DO] =D UW1', ' [DOES]=D AH Z', ' [DOING]=D UW IH NX',
    ' [DOW]=D AW1', '[DU]A=JH UW1', '[D]=D',
  ],
  E: [
    '#:[E] =', "'^:[E] =", ' :[E] =IY', '#[ED] =D', '#:[E]D =', '[EV]ER=EH V', '[E]^%=IY', '[ERI]#=IY R IY', '[ERI]=EH R IH',
    '#:[ER]#=ER', '[ER]#=EH R', '[ER]=ER', ' [EVEN]=IY V EH N', '#:[E]W=', '@[EW]=UW', '[EW]=Y UW', '[E]O=IY', '#:&[ES] =IH Z',
    '#:[E]S =', '#:[ELY] =L IY', '#:[EMENT]=M EH N T', '[EFUL]=F UH L', '[EE]=IY', '[EARN]=ER N', ' [EAR]^=ER', '[EAD]=EH D', '#:[EA] =IY AX',
    '[EA]SU=EH', '[EA]=IY', '[EIGH]=EY', '[EI]=IY', ' [EYE]=AY', '[EY]=IY', '[EU]=Y UW', '[E]=EH',
  ],
  F: ['[FUL]=F UH1 L', '[F]=F'],
  G: ['[GIV]=G IH V', ' [G]I^=G', '[GE]T=G EH', 'SU[GGES]=G JH EH S', '[GG]=G', ' B#[G]=G', '[G]+=JH', '[GREAT]=G R EY T', '#[GH]=', '[G]=G'],
  H: [' [HAV]=HH AE V', ' [HERE]=HH IY R', ' [HOUR]=AW ER', '[HOW]=HH AW', '[H]#=HH', '[H]='],
  I: [
    ' [IN]=IH N', ' [I] =AY', '[IN]D=AY N', '[IER]=IY ER', '#:R[IED] =IY D', '[IED] =AY D', '[IEN]=IY EH N', '[IE]T=AY EH',
    ' :[I]%=AY', '[I]%=IY', '[IE]=IY', '[I]^+:#=IH', '[IR]#=AY R', '[IZ]%=AY Z', '[IS]%=AY Z', '[I]D%=AY', '+^[I]^+=IH',
    '[I]T%=AY', '#^:[I]^+=IH', '[I]^+=AY', '[IR]=ER', '[IGH]=AY', '[ILD]=AY L D', '[IGN] =AY N', '[IGN]^=AY N', '[IGN]%=AY N',
    '[IQUE]=IY K', '[I]=IH',
  ],
  J: ['[J]=JH'],
  K: [' [K]N=', '[K]=K'],
  L: ['[LO]C#=L OW1', 'L[L]=', '#^:[L]%=AX L', '[LEAD]=L IY D', '[L]=L'],
  M: ['[MOV]=M UW V', '[M]=M'],
  N: ['E[NG]+=N JH', '[NG]R=NX G', '[NG]#=NX G', '[NGL]%=NX G AX L', '[NG]=NX', '[NK]=NX K', ' [NOW] =N AW1', '[N]=N'],
  O: [
    '[OF] =AX V', '[OROUGH]=ER OW', '#:[OR] =ER', '#:[ORS] =ER Z', '[OR]=AO R', ' [ONE]=W AH N', '[OW]=OW', ' [OVER]=OW V ER',
    '[OV]=AH V', '[O]^%=OW', '[O]^EN=OW', '[O]^I#=OW', '[OL]D=OW L', '[OUGHT]=AO T', '[OUGH]=AH F', ' [OU]=AW', 'H[OU]S#=AW',
    '[OUS]=AX S', '[OUR]=AO R', '[OULD]=UH D', '^[OU]^L=AH', '[OUP]=UW P', '[OU]=AW', '[OY]=OY', '[OING]=OW IH NX', '[OI]=OY',
    '[OOR]=AO R', '[OOK]=UH K', '[OOD]=UH D', '[OO]=UW', '[O]E=OW', '[O] =OW', '[OA]=OW', ' [ONLY]=OW N L IY', ' [ONCE]=W AH N S',
    "[ON'T]=OW N T", 'C[O]N=AA', '[O]NG=AO', ' ^:[O]N=AH', 'I[ON]=AX N', '#:[ON] =AX N', '#^[ON]=AX N', '[O]ST =OW',
    '[OF]^=AO F', '[OTHER]=AH DH ER', '[OSS] =AO S', '#^:[OM]=AH M', '[O]=AA',
  ],
  P: ['[PH]=F', '[PEOP]=P IY1 P', '[POW]=P AW1', '[PUT] =P UH1 T', '[P]=P'],
  Q: ['[QUAR]=K W AO R', '[QU]=K W', '[Q]=K'],
  R: [' [RE]^#=R IY', '[R]=R'],
  S: [
    '[SH]=SH', '#[SION]=ZH AX N', '[SOME]=S AH M', '#[SUR]#=ZH ER', '[SUR]#=SH ER', '#[SU]#=ZH UW', '#[SSU]#=SH UW', '#[SED] =Z D',
    '#[S]#=Z', '[SAID]=S EH D', '^[SION]=SH AX N', '[S]S=', '.[S] =Z', '#:.E[S] =Z', '#^:##[S] =Z', '#^:#[S] =S',
    'U[S] =S', ' :#[S] =Z', ' [SCH]=S K', '[S]C+=', '#[SM]=Z M', "#[SN]'=Z AX N", '[S]=S',
  ],
  T: [
    ' [THE] =DH AX', '[TO] =T UW', '[THAT] =DH AE T', ' [THIS] =DH IH S', ' [THEY]=DH EY', ' [THERE]=DH EH R', '[THER]=DH ER',
    '[THEIR]=DH EH R', ' [THAN] =DH AE N', ' [THEM] =DH EH M', '[THESE] =DH IY Z', ' [THEN]=DH EH N', '[THROUGH]=TH R UW',
    '[THOSE]=DH OW Z', '[THOUGH] =DH OW', ' [THUS]=DH AH S', '[TH]=TH', '#:[TED] =T IH D', 'S[TI]#N=CH', '[TI]O=SH', '[TI]A=SH',
    '[TIEN]=SH AX N', '[TUR]#=CH ER', '[TU]A=CH UW', ' [TWO]=T UW', '[T]=T',
  ],
  U: [
    ' [UN]I=Y UW N', ' [UN]=AH N', ' [UPON]=AX P AO N', '@[UR]#=UH R', '[UR]#=Y UH R', '[UR]=ER', '[U]^ =AH', '[U]^^=AH', '[UY]=AY',
    ' G[U]#=', 'G[U]%=', 'G[U]#=W', '#N[U]=Y UW', '@[U]=UW', '[U]=Y UW',
  ],
  V: ['[VIEW]=V Y UW', '[V]=V'],
  W: [
    ' [WERE]=W ER', '[WA]S=W AA', '[WA]T=W AA', '[WHERE]=WH EH R', '[WHAT]=WH AA T', '[WHOL]=HH OW L', '[WHO]=HH UW', '[WH]=WH',
    '[WAR]=W AO R', '[WOR]^=W ER', '[WR]=R', '[W]=W',
  ],
  X: [' [X]=S', '[X]=K S'],
  Y: [
    '[YOUNG]=Y AH NX', ' [YOU]=Y UW', ' [YES]=Y EH S', ' [Y]=Y', '#^:[Y] =IY', '#^:[Y]I=IY', ' :[Y] =AY', ' :[Y]#=AY',
    ' :[Y]^+:#=IH', ' :[Y]^#=AY', '[Y]=IH',
  ],
  Z: ['[Z]=Z'],
};

const OPS: Record<string, string> = {
  '#': '[AEIOUY]+', '.': '[BDVGJLMNRWZ]', '%': '(?:ER|E|ES|ED|ING|ELY)', '&': '(?:[SCGZXJ]|CH|SH)',
  '@': '(?:[TSRDLZNJ]|TH|CH|SH)', '^': '[BCDFGHJKLMNPQRSTVWXZ]', '+': '[EIY]', ':': '[BCDFGHJKLMNPQRSTVWXZ]*', ' ': '\\b',
};

const ARPA: Record<string, string> = {
  AO: 'ɔ', AA: 'ɑ', IY: 'i', UW: 'u', EH: 'ɛ', IH: 'ɪ', UH: 'ʊ', AH: 'ə', AE: 'æ', AX: 'ə', EY: 'eɪ', AY: 'aɪ',
  OW: 'oʊ', AW: 'aʊ', OY: 'ɔɪ', P: 'p', B: 'b', T: 't', D: 'd', K: 'k', G: 'ɡ', CH: 'tʃ', JH: 'dʒ', F: 'f',
  V: 'v', TH: 'θ', DH: 'ð', S: 's', Z: 'z', SH: 'ʃ', ZH: 'ʒ', HH: 'h', M: 'm', N: 'n', NX: 'ŋ', NG: 'ŋ',
  L: 'l', R: 'ɹ', ER: 'ɚ', W: 'w', WH: 'w', Y: 'j',
  AA0: 'ɑ', AA1: 'ˈɑ', AA2: 'ˌɑ', AE0: 'æ', AE1: 'ˈæ', AE2: 'ˌæ', AH0: 'ə', AH1: 'ˈʌ', AH2: 'ˌʌ', AO0: 'ɔ',
  AO1: 'ˈɔ', AO2: 'ˌɔ', AW0: 'aʊ', AW1: 'ˈaʊ', AW2: 'ˌaʊ', AY0: 'aɪ', AY1: 'ˈaɪ', AY2: 'ˌaɪ', EH0: 'ɛ', EH1: 'ˈɛ',
  EH2: 'ˌɛ', ER0: 'ɚ', ER1: 'ˈɝ', ER2: 'ˌɝ', EY0: 'eɪ', EY1: 'ˈeɪ', EY2: 'ˌeɪ', IH0: 'ɪ', IH1: 'ˈɪ', IH2: 'ˌɪ',
  IY0: 'i', IY1: 'ˈi', IY2: 'ˌi', OW0: 'oʊ', OW1: 'ˈoʊ', OW2: 'ˌoʊ', OY0: 'ɔɪ', OY1: 'ˈɔɪ', OY2: 'ˌɔɪ', UH0: 'ʊ',
  UH1: 'ˈʊ', UH2: 'ˌʊ', UW0: 'u', UW1: 'ˈu', UW2: 'ˌu',
};
const MISAKI: Record<string, string[]> = {
  'ɚ': ['ɜ', 'ɹ'], 'ˈɝ': ['ˈɜ', 'ɹ'], 'ˌɝ': ['ˌɜ', 'ɹ'], 'tʃ': ['ʧ'], 'dʒ': ['ʤ'],
  'eɪ': ['A'], 'ˈeɪ': ['ˈA'], 'ˌeɪ': ['ˌA'], 'aɪ': ['I'], 'ˈaɪ': ['ˈI'], 'ˌaɪ': ['ˌI'], 'aʊ': ['W'], 'ˈaʊ': ['ˈW'], 'ˌaʊ': ['ˌW'],
  'ɔɪ': ['Y'], 'ˈɔɪ': ['ˈY'], 'ˌɔɪ': ['ˌY'], 'oʊ': ['O'], 'ˈoʊ': ['ˈO'], 'ˌoʊ': ['ˌO'], 'əʊ': ['Q'], 'ˈəʊ': ['ˈQ'], 'ˌəʊ': ['ˌQ'],
};

/** Letter names (HeadTTS's charactersToPhonemes), for a letter on its own like the R in "R-410A". */
const LETTER_NAMES: Record<string, string> = {
  B: 'bˈi', C: 'sˈi', D: 'dˈi', E: 'ˈi', F: 'ˈɛf', G: 'ʤˈi', H: 'ˈAʧ', J: 'ʤˈA', K: 'kˈA', L: 'ˈɛl', M: 'ˈɛm', N: 'ˈɛn',
  O: 'ˈO', P: 'pˈi', Q: 'kjˈu', R: 'ˈɑɹ', S: 'ˈɛs', T: 'tˈi', U: 'jˈu', V: 'vˈi', W: 'dˈʌbəlju', X: 'ˈɛks', Y: 'wˈI', Z: 'zˈi',
};

interface Rule { regex: RegExp; move: number; phonemes: string[] }
let compiled: Record<string, Rule[]> | null = null;
function rules(): Record<string, Rule[]> {
  if (compiled) return compiled;
  const out: Record<string, Rule[]> = {};
  for (const key of Object.keys(RULES)) {
    out[key] = RULES[key].map((rule) => {
      const posL = rule.indexOf('['), posR = rule.indexOf(']'), posE = rule.indexOf('=');
      const left = rule.substring(0, posL), letters = [...rule.substring(posL + 1, posR)];
      const right = rule.substring(posR + 1, posE), sounds = rule.substring(posE + 1);
      letters[0] = letters[0].toLowerCase();
      const exp = [...left].map((x) => OPS[x] || x).join('') + letters.join('') + [...right].map((x) => OPS[x] || x).join('');
      const phonemes: string[] = [];
      if (sounds.length) for (const ph of sounds.split(' ')) { const ipa = ARPA[ph]; phonemes.push(...(has(MISAKI, ipa) ? MISAKI[ipa] : [ipa])); }
      return { regex: new RegExp(exp), move: letters.length, phonemes };
    });
  }
  return (compiled = out);
}

const DIGITS = ['OH', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
const ONES = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
const TEENS = ['TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const DECADES: Record<number, string> = { 20: 'TWENTIES', 30: 'THIRTIES', 40: 'FORTIES', 50: 'FIFTIES', 60: 'SIXTIES', 70: 'SEVENTIES', 80: 'EIGHTIES', 90: 'NINETIES' };
const ORDINALS: Record<number, string> = {
  1: 'FIRST', 2: 'SECOND', 3: 'THIRD', 4: 'FOURTH', 5: 'FIFTH', 6: 'SIXTH', 7: 'SEVENTH', 8: 'EIGHTH', 9: 'NINTH', 10: 'TENTH',
  11: 'ELEVENTH', 12: 'TWELFTH', 13: 'THIRTEENTH', 14: 'FOURTEENTH', 15: 'FIFTEENTH', 16: 'SIXTEENTH', 17: 'SEVENTEENTH', 18: 'EIGHTEENTH',
  19: 'NINETEENTH', 20: 'TWENTIETH', 30: 'THIRTIETH', 40: 'FORTIETH', 50: 'FIFTIETH', 60: 'SIXTIETH', 70: 'SEVENTIETH', 80: 'EIGHTIETH',
  90: 'NINETIETH',
};

function digitByDigit(num: string | number): string { return String(num).split('').map((d) => DIGITS[Number(d)] ?? '').join(' '); }
function tens(num: string | number): string {
  const n = Number(num);
  if (n < 10) return (n !== 0 && String(num).startsWith('0') ? 'OH ' : '') + ONES[n];
  if (n < 20) return TEENS[n - 10];
  return (TENS[Math.floor(n / 10)] + ' ' + ONES[n % 10]).trim();
}
function setsOfTwo(num: string | number): string { const s = String(num); return tens(s.substring(0, 2)) + ' ' + tens(s.substring(2, 4)); }
function hundreds(n: number): string { return n > 99 ? ONES[Math.floor(n / 100)] + ' HUNDRED ' + tens(n % 100) : tens(n); }
function thousands(n: number): string { return n >= 1000 ? hundreds(Math.floor(n / 1000)) + ' THOUSAND ' + hundreds(n % 1000) : hundreds(n); }
function millions(n: number): string { return n >= 1000000 ? millions(Math.floor(n / 1000000)) + ' MILLION ' + thousands(n % 1000000) : thousands(n); }

/** A number in words. Not "plain" = it may be a year (two by two) or a code (digit by digit), as HeadTTS guesses. */
function numberWords(num: string, plain = false): string {
  const n = parseFloat(num);
  const v = Number(num);
  if (num === '0') return 'ZERO';
  if (v < 0) return 'MINUS ' + numberWords(String(Math.abs(v)), plain).trim();
  if (n && !Number.isInteger(n)) {
    const [whole, part] = String(n).split('.');
    return numberWords(whole, plain).trim() + ' POINT ' + digitByDigit(part).trim();
  }
  if (num.startsWith('0')) return digitByDigit(num).trim();
  if (!plain && ((v < 1000 && v > 99 && v % 100 !== 0) || (v > 10000 && v < 1000000))) return digitByDigit(num).trim();
  if (!plain && ((v > 1000 && v < 2000) || (v > 2009 && v < 3000))) return v % 100 !== 0 ? setsOfTwo(num).trim() : tens(num.substring(0, 2)).trim() + ' HUNDRED';
  return millions(v).trim();
}

function decade(d: string): string {
  const num = parseInt(d);
  const short = !isNaN(num) && d.length === 2;
  const long = !isNaN(num) && d.length > 2 && num > 0 && num <= 3000;
  const th = long && num % 1000 === 0 ? Math.floor(num / 1000) : null;
  const hu = long && !th ? Math.floor(num / 100) : null;
  const te = short || long ? Math.floor((num % 100) / 10) * 10 : null;
  const s: string[] = [];
  if (th) s.push(numberWords(String(th)).trim(), 'THOUSANDS');
  else {
    if (hu) s.push(numberWords(String(hu)).trim());
    if (te) s.push(DECADES[te] || numberWords(String(te)).trim() + 'S');
    else if (hu) s.push('HUNDREDS');
    else s.push(d);
  }
  return s.join(' ');
}

function ordinal(num: number): string {
  if (has(ORDINALS, String(num))) return ORDINALS[num];
  const h = Math.floor(num / 100), t = Math.floor((num % 100) / 10) * 10, o = num % 10;
  const s: string[] = [];
  if (h) { s.push(numberWords(String(h)).trim()); s.push(t || o ? 'HUNDRED' : 'HUNDREDTH'); }
  if (t) s.push(o ? numberWords(String(t)).trim() : ORDINALS[t]);
  if (o) s.push(ORDINALS[o]);
  return s.join(' ');
}

/** Numbers in one word (HeadTTS's partSetText). */
function numbersIn(text: string): string {
  if (!/\d/.test(text)) return text;
  let t = text.replace(/\b(\d{2,4})[''']?\s?[sS](?=\s|[.,!?;:]|$)/g, (m, d: string) => { const r = decade(d); return r === d ? m : r; });
  t = t.replace(/\b(\d+)\s*(st|nd|rd|th)(?=\s|[.,!?;:]|$)/gi, (_m, n: string) => ordinal(Number(n)));
  t = t.replace(/\b(\w*?)(\d+)([A-Za-z]+)\b/g, (_m, pre: string, n: string, l: string) => `${pre}${numberWords(n)} ${l}`)
    .replace(/\b([A-Za-z]+)(\d+)(\w*?)\b/g, (_m, l: string, n: string, suf: string) => `${l} ${numberWords(n)}${suf}`);
  return t.replace(/-?(?:\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/g, (m, dec?: string) => {
    let s = m, plain = false;
    if (/,/.test(s)) { s = s.replace(/,/g, ''); plain = true; }
    if (dec) plain = true;
    return numberWords(s, plain);
  });
}

/** Drift's own: symbols HeadTTS leaves out, said as words, before the text is cut into words. */
function symbolsIn(text: string): string {
  return text
    .replace(/[$](\d[\d,]*(?:\.\d+)?)/g, (_m, n: string) => `${n} ${n === '1' ? 'dollar' : 'dollars'}`)
    .replace(/(\d)\s*°\s*F\b/g, '$1 degrees Fahrenheit')
    .replace(/(\d)\s*°\s*C\b/g, '$1 degrees Celsius')
    .replace(/°/g, ' degrees')
    .replace(/(\d)\s*%/g, '$1 percent')
    .replace(/%/g, ' percent')
    .replace(/\s&\s/g, ' and ')
    .replace(/(\d)\s*\+\s*(\d)/g, '$1 plus $2');
}

/** Words of a text, each with the whitespace in front of the next one (HeadTTS's splitText). */
function splitText(s: string): string[] {
  const parts: string[] = [];
  const chars = [...s];
  let last = 0, found = false, part = '';
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const type = WHITE.test(c) ? 1 : 2;
    if (i === chars.length - 1) parts.push(part + c);
    else if (found && type === 2 && type !== last) { parts.push(part); part = c; last = type; found = true; }
    else { part += c; last = type; found = found || type === 2; }
  }
  return parts;
}

function normalizeUpper(s: string): string[] {
  const out: string[] = [];
  for (let c of [...s.toUpperCase()]) {
    if (has(LETTERS, c)) out.push(LETTERS[c]);
    else if (has(PUNCT, c)) out.push(PUNCT[c]);
    else {
      c = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
      if (has(LETTERS, c)) out.push(LETTERS[c]);
    }
  }
  return out;
}

/** Punctuation and words of one part (HeadTTS's partSetSpeak): type 1 = marks, 2 = a word. */
function speakOf(text: string): { type: 1 | 2; word: string }[] {
  const out: { type: 1 | 2; word: string }[] = [];
  const chars = normalizeUpper(text);
  let word = '', last = 0;
  for (let i = 0; i < chars.length; i++) {
    const isLast = i === chars.length - 1;
    const c = chars[i];
    const next = isLast ? null : chars[i + 1];
    const isP = has(PUNCT, c);
    const isMid = !isLast && has(PUNCT_MID, c) && !has(PUNCT, next!);
    const type: 1 | 2 = isP && !isMid ? 1 : 2;
    if (type === last) word += c;
    else { if (word) out.push({ type: last as 1 | 2, word }); word = c; last = type; }
    if (isLast && word) out.push({ type, word });
  }
  return out;
}

export class English {
  private dict = new Map<string, string>();

  /** `dictionary` = the text of en-us.txt (word, tab, sounds; ";;;" lines are comments). */
  constructor(dictionary = '') {
    for (const line of dictionary.split(/\r?\n/)) {
      if (!line || line.startsWith(';;;')) continue;
      const tab = line.indexOf('\t');
      if (tab <= 0) continue;
      const end = line.indexOf('\t', tab + 1);
      this.dict.set(line.slice(0, tab), line.slice(tab + 1, end < 0 ? undefined : end));
    }
  }

  get size() { return this.dict.size; }

  /** One normalized upper-case word to sounds: the dictionary first, then the letter-to-sound rules. */
  word(w: string): string[] {
    const out: string[] = [];
    if (has(LETTER_NAMES, w)) return [...LETTER_NAMES[w]];
    // Drift's own: "R-FOUR" isn't in the dictionary, but its halves are.
    if (w.includes('-') && !this.dict.has(w)) {
      const halves = w.split('-').filter(Boolean);
      if (halves.length > 1) return halves.flatMap((h, i) => (i ? [' ', ...this.word(h)] : this.word(h)));
    }
    let s = w;
    const whole = this.dict.get(s);
    if (whole !== undefined) { out.push(...whole); s = ''; }
    else if (s.length >= 5) {
      for (let i = 1; i < 3; i++) {
        const head = this.dict.get(s.substring(0, s.length - i));
        if (head !== undefined) { out.push(...head); s = s.substring(s.length - i); break; }
      }
    }
    if (s.length) {
      const rs = rules();
      const chars = [...s];
      let i = 0;
      while (i < chars.length) {
        const c = chars[i];
        if (has(PUNCT, c)) { out.push(PUNCT[c]); i++; continue; }
        const set = rs[c];
        if (!set) { i++; continue; }
        const test = s.substring(0, i) + c.toLowerCase() + s.substring(i + 1);
        let moved = false;
        for (const rule of set) {
          if (rule.regex.test(test)) { out.push(...rule.phonemes); i += rule.move; moved = true; break; }
        }
        if (!moved) i++; // every letter's last rule matches, so this never happens; it just can't loop forever
      }
    }
    return out;
  }

  /** A sentence to the sound string Kokoro's tokenizer reads. */
  phonemize(text: string): string {
    const clean = symbolsIn(text.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim());
    if (!clean) return '';
    const out: string[] = [];
    for (const part of splitText(clean)) {
      for (const s of speakOf(numbersIn(part))) {
        if (s.type === 1) out.push(...s.word);
        else out.push(...this.word(s.word));
      }
    }
    // Kokoro has no "-" or "'": a dash between words is a short pause (space), an apostrophe left over goes.
    return out.join('').replace(/-/g, ' ').split('').filter((c) => KOKORO.has(c)).join('').replace(/ {2,}/g, ' ').trim();
  }
}
