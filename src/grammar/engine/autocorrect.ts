// Fix common typos as you type: the list and the rules, with nothing from the app in it (so the tests can run it).
// Only slips that are never what you meant: a fixed list of typos, missing apostrophes, a lone "i", and two capitals
// at the start of a word ("THe").

const TYPOS: Record<string, string> = {
  teh: 'the', hte: 'the', adn: 'and', nad: 'and', taht: 'that', thta: 'that', tihs: 'this', thsi: 'this', wiht: 'with', iwth: 'with', whith: 'with',
  thier: 'their', theri: 'their', wich: 'which', whcih: 'which', becuase: 'because', becasue: 'because', beacuse: 'because', becuse: 'because',
  recieve: 'receive', recieved: 'received', recieving: 'receiving', reciept: 'receipt', definately: 'definitely', definatly: 'definitely',
  defintely: 'definitely', seperate: 'separate', seperately: 'separately', occured: 'occurred', occuring: 'occurring', occurence: 'occurrence',
  untill: 'until', accross: 'across', acheive: 'achieve', acheived: 'achieved', adress: 'address', agian: 'again', alot: 'a lot', alreday: 'already',
  alwasy: 'always', allways: 'always', anohter: 'another', aparent: 'apparent', apparantly: 'apparently', appointmnet: 'appointment',
  aroudn: 'around', arond: 'around', availble: 'available', avaliable: 'available', availabe: 'available', beleive: 'believe', beleived: 'believed',
  beggining: 'beginning', begining: 'beginning', buisness: 'business', bussiness: 'business',
  catagory: 'category', cheif: 'chief', collegue: 'colleague', comming: 'coming', commitee: 'committee', completly: 'completely',
  concious: 'conscious', coudl: 'could', woudl: 'would', shoudl: 'should', custmer: 'customer', cutsomer: 'customer',
  custoemr: 'customer', definate: 'definite', diffrent: 'different', diferent: 'different', dissapoint: 'disappoint', doign: 'doing',
  embarass: 'embarrass', enviroment: 'environment', equipement: 'equipment', equiptment: 'equipment', exmaple: 'example', excersize: 'exercise',
  existance: 'existence', experiance: 'experience', familar: 'familiar', finaly: 'finally', freind: 'friend', firend: 'friend', foward: 'forward',
  goverment: 'government', gaurd: 'guard', garantee: 'guarantee', guarentee: 'guarantee', happend: 'happened', harrass: 'harass', heigth: 'height',
  hieght: 'height', immediatly: 'immediately', imediately: 'immediately', independant: 'independent', intresting: 'interesting',
  instalation: 'installation', installtion: 'installation', jsut: 'just', knwo: 'know', konw: 'know',
  libary: 'library', liek: 'like', maintainance: 'maintenance', maintenence: 'maintenance', maintnance: 'maintenance', managment: 'management',
  mesage: 'message', mispell: 'misspell', neccessary: 'necessary', necesary: 'necessary', neccesary: 'necessary', noticable: 'noticeable',
  occassion: 'occasion', ocasion: 'occasion', oppurtunity: 'opportunity', orignal: 'original', paralel: 'parallel', peice: 'piece',
  peopel: 'people', poeple: 'people', posible: 'possible', possable: 'possible', priviledge: 'privilege', probaly: 'probably', probly: 'probably',
  realy: 'really', reccomend: 'recommend', recomend: 'recommend', refered: 'referred', refering: 'referring', relevent: 'relevant',
  remeber: 'remember', rember: 'remember', replacment: 'replacement', resturant: 'restaurant', scedule: 'schedule', schedual: 'schedule',
  shedule: 'schedule', sieze: 'seize', similiar: 'similar', sincerly: 'sincerely', somthing: 'something', soemthing: 'something',
  succesful: 'successful', successfull: 'successful', suprise: 'surprise', surprize: 'surprise', thermostate: 'thermostat', thnak: 'thank',
  thansk: 'thanks', thakns: 'thanks', tommorow: 'tomorrow', tommorrow: 'tomorrow', tomorow: 'tomorrow', togehter: 'together', truely: 'truly',
  unfortunatly: 'unfortunately', usualy: 'usually', vaccum: 'vacuum', vaccuum: 'vacuum', warrenty: 'warranty', warantee: 'warranty',
  wether: 'whether', wierd: 'weird', wendsday: 'Wednesday', wensday: 'Wednesday', febuary: 'February', yuo: 'you', yoru: 'your', waht: 'what',
  whne: 'when', wehn: 'when', hwo: 'how', nto: 'not', tehm: 'them', tehy: 'they', tehn: 'then',
  // missing apostrophes (only the ones that are not words on their own)
  dont: "don't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", arent: "aren't", wasnt: "wasn't", werent: "weren't", couldnt: "couldn't",
  shouldnt: "shouldn't", wouldnt: "wouldn't", hasnt: "hasn't", havent: "haven't", hadnt: "hadn't", thats: "that's", whats: "what's",
  heres: "here's", theres: "there's", youre: "you're", theyre: "they're", weve: "we've", youve: "you've", theyve: "they've", im: "I'm", ive: "I've",
  "i'm": "I'm", "i've": "I've", "i'll": "I'll", "i'd": "I'd",
};
/** Short ones only count when written small ("IM" and "IVE" in capitals stay). */
const SMALL_ONLY = new Set(['im', 'ive', 'nto', 'hwo']);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Three-letter words that get "THe" -> "The". Others are left alone: "IDs", "PCs", "GHz", "MWh" are right as they are. */
const THREE = new Set(['the', 'and', 'but', 'for', 'you', 'not', 'are', 'was', 'can', 'has', 'had', 'his', 'her', 'she', 'its', 'our', 'out', 'who', 'how',
  'why', 'yes', 'all', 'any', 'one', 'two', 'get', 'got', 'let', 'may', 'new', 'now', 'see', 'use', 'did', 'they', 'this', 'that']);

/** Characters that finish a word. */
export const ENDS_WORD = /^[ .,;:!?)\n]$/;
export const WORD_BEFORE = /[A-Za-z][A-Za-z'\u2019]*$/;

/** The fix for the word just finished, or null. `end` is the character that finished it; `mine` = words in your dictionary. */
export function fixWord(word: string, end: string, mine: (low: string) => boolean = () => false): string | null {
  if (word.length > 20) return null;
  const low = word.toLowerCase().replace(/\u2019/g, "'");
  if (mine(low)) return null; // in your dictionary: you meant it
  // A lone i. Not before a period: "i.e." is on its way.
  if (word === 'i') return end === '.' ? null : 'I';
  if (own(TYPOS, low)) {
    if (SMALL_ONLY.has(low) && word !== low) return null;
    const fix = TYPOS[low];
    if (word === low) return fix;
    if (word === low.toUpperCase() && word.length > 1) return fix.toUpperCase();
    return fix.slice(0, 1).toUpperCase() + fix.slice(1);
  }
  // Two capitals at the start: "THe" -> "The", "WHen" -> "When".
  if (/^[A-Z]{2}[a-z]+$/.test(word) && (word.length > 3 ? /[a-z]{2}$/.test(word) : THREE.has(low))) return word.slice(0, 1) + word.slice(1).toLowerCase();
  return null;
}

/** In a note: is this place inside code (a ``` block or `inline`), the properties at the top, a link or a web address? */
export function inCode(before: string): boolean {
  const line = before.slice(before.lastIndexOf('\n') + 1);
  if ((line.match(/`/g) ?? []).length % 2 === 1) return true;
  if (/(?:https?:\/\/|www\.|\[\[|\]\()\S*$/.test(line) || /^(?: {4}|\t)/.test(line)) return true;
  if ((before.match(/^(?:```|~~~)/gm) ?? []).length % 2 === 1) return true;
  return /^---[ \t]*\n/.test(before) && !/\n(?:---|\.\.\.)[ \t]*\n/.test(before);
}
