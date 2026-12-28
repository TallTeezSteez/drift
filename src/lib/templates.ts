// Document templates. Each one sets the page (font, size, spacing, indent, margins) and fills in the
// standard parts, so a paper starts out in the right format. Formats follow the current style guides:
// MLA 9th edition, APA 7th edition (student paper), Chicago 17th (notes-bibliography student paper),
// and standard manuscript format for books and stories. These keep their required format, so they have no looks;
// everything else is a designed template in designs.ts.

import { DEFAULT_PAGE, type PageStyle } from './page';
export type { PageStyle };

export interface DocTemplate {
  id: string;
  name: string;
  group: 'School' | 'Writing' | 'Work' | 'Basic' | 'Trade' | 'Plan' | 'Home' | 'Creative';
  desc: string;
  page: PageStyle;
  /** Body as HTML. {{date}}, {{mla-date}} and {{year}} are filled in when the doc is made. */
  html: string;
}

// Paragraph helpers. data-pstyle: "noindent" (no first-line indent) or "hang" (hanging indent, for works cited).
const c = (t: string, bold = false) => `<p data-pstyle="noindent" style="text-align: center">${bold ? `<strong>${t}</strong>` : t}</p>`;
const n = (t: string) => `<p data-pstyle="noindent">${t}</p>`;
const p = (t: string) => `<p>${t}</p>`;
const hang = (t: string) => `<p data-pstyle="hang">${t}</p>`;
const br = '<div data-type="page-break"></div>';
const h = (lvl: number, t: string, center = false) => `<h${lvl}${center ? ' style="text-align: center"' : ''}>${t}</h${lvl}>`;


// Small helpers: colored text and a fancy font. (Designed templates with looks live in designs.ts.)
const col = (t: string, color: string) => `<span style="color: ${color}">${t}</span>`;
const font = (t: string, family: string, size?: number) => `<span style="font-family: '${family}'${size ? `; font-size: ${size}pt` : ''}">${t}</span>`;
const blank = (n2: number) => Array.from({ length: n2 }, () => '<p></p>').join('');
const C = { navy: '#1E3A5F', blue: '#2563EB', teal: '#0F766E', green: '#15803D', orange: '#C2410C', red: '#B91C1C', purple: '#6D28D9', pink: '#BE185D', gold: '#A16207', gray: '#4B5563' };

const PAPER: PageStyle = { font: 'Times New Roman', size: 12, line: 2, indent: true, margin: 1, after: 0 };

export const TEMPLATES: DocTemplate[] = [
  {
    id: 'blank', name: 'Blank document', group: 'Basic', desc: 'Empty page, normal spacing.',
    page: DEFAULT_PAGE, html: '',
  },
  {
    id: 'mla', name: 'MLA essay', group: 'School',
    desc: 'MLA 9th edition. Times New Roman 12, double spaced, 1" margins, last name and page number top right, heading block, Works Cited.',
    page: { ...PAPER, sheet: { head: 'Last Name', headAt: 'right', num: 'tr' } },
    html: [
      n('Your Name'), n('Instructor Name'), n('Course Number'), n('{{mla-date}}'),
      c('Title of Your Essay'),
      p('Start your introduction here. End the first paragraph with your thesis: the main point the essay will prove.'),
      p('Body paragraph. Open with a topic sentence, give evidence, and cite it in the text like this (Author 23).'),
      p('Conclusion. Restate the thesis in new words and say why it matters.'),
      br,
      c('Works Cited'),
      hang('Last Name, First Name. <em>Title of Book</em>. Publisher, Year.'),
      hang('Last Name, First Name. “Title of Article.” <em>Name of Journal</em>, vol. 1, no. 1, Year, pp. 1–10.'),
    ].join(''),
  },
  {
    id: 'apa', name: 'APA paper', group: 'School',
    desc: 'APA 7th edition student paper. Title page, double spaced, 1" margins, page number top right, References.',
    page: { ...PAPER, sheet: { num: 'tr' } },
    html: [
      n('&nbsp;'), n('&nbsp;'), n('&nbsp;'),
      c('Title of Your Paper', true), n('&nbsp;'),
      c('Your Name'), c('Department, University Name'), c('Course Number: Course Name'), c('Instructor Name'), c('{{date}}'),
      br,
      c('Title of Your Paper', true),
      p('Introduction. Do not label it "Introduction". State the problem, review what is known, and give your purpose.'),
      h(2, 'Level 1 Heading', true),
      p('Body text. Cite sources like this (Author, {{year}}) or Author ({{year}}) found that…'),
      h(3, 'Level 2 Heading'),
      p('More body text.'),
      h(2, 'Conclusion', true),
      p('Sum up what you found and why it matters.'),
      br,
      c('References', true),
      hang('Author, A. A. (Year). <em>Title of work: Capital letter also for subtitle</em>. Publisher.'),
      hang('Author, A. A., &amp; Author, B. B. (Year). Title of article. <em>Name of Journal, 1</em>(1), 1–10. https://doi.org/xxxx'),
    ].join(''),
  },
  {
    id: 'chicago', name: 'Chicago paper', group: 'School',
    desc: 'Chicago 17th edition (notes and bibliography). Title page, double spaced, page number top right (not on the title page), Bibliography.',
    page: { ...PAPER, sheet: { num: 'tr', skipFirst: true } },
    html: [
      n('&nbsp;'), n('&nbsp;'), n('&nbsp;'), n('&nbsp;'),
      c('Title of Your Paper'), n('&nbsp;'), n('&nbsp;'), n('&nbsp;'),
      c('Your Name'), c('Course Name'), c('{{date}}'),
      br,
      p('Introduction. Give each source a footnote the first time you use it.'),
      p('Body paragraph.'),
      p('Conclusion.'),
      br,
      c('Bibliography'),
      hang('Last Name, First Name. <em>Title of Book</em>. Place: Publisher, Year.'),
      hang('Last Name, First Name. “Title of Article.” <em>Journal</em> 1, no. 1 (Year): 1–10.'),
    ].join(''),
  },
  {
    id: 'research', name: 'Research paper', group: 'School',
    desc: 'Abstract, Introduction, Methods, Results, Discussion, References. APA-style page.',
    page: PAPER,
    html: [
      c('Title of the Study', true), c('Your Name'), c('University Name'), c('{{date}}'),
      br,
      c('Abstract', true),
      n('One paragraph, 150–250 words: the question, how you studied it, what you found, and what it means.'),
      n('<em>Keywords:</em> keyword one, keyword two, keyword three'),
      br,
      h(2, 'Introduction', true), p('Background, the gap in what is known, and your research question or hypothesis.'),
      h(2, 'Methods', true),
      h(3, 'Participants'), p('Who or what was studied, and how they were chosen.'),
      h(3, 'Materials and Procedure'), p('What you used and the steps, so someone could repeat it.'),
      h(2, 'Results', true), p('What you found. Put the numbers here, with tables or figures.'),
      h(2, 'Discussion', true), p('What the results mean, limits of the study, and ideas for future research.'),
      br,
      c('References', true),
      hang('Author, A. A. (Year). Title of article. <em>Journal, 1</em>(1), 1–10.'),
    ].join(''),
  },
  {
    id: 'lab', name: 'Lab report', group: 'School',
    desc: 'Purpose, hypothesis, materials, procedure, data, analysis, conclusion.',
    page: { font: 'Calibri', size: 11, line: 1.15, indent: false, margin: 1, after: 8 },
    html: [
      h(1, 'Lab Title', true), c('Your Name · Lab Partner(s) · Course · {{date}}'),
      h(2, 'Purpose'), p('What the experiment is meant to find out.'),
      h(2, 'Hypothesis'), p('If …, then …, because …'),
      h(2, 'Materials'), '<ul><li><p>Item</p></li><li><p>Item</p></li></ul>',
      h(2, 'Procedure'), '<ol><li><p>Step one.</p></li><li><p>Step two.</p></li></ol>',
      h(2, 'Data'),
      '<table><tbody><tr><th><p>Trial</p></th><th><p>Measurement</p></th><th><p>Notes</p></th></tr><tr><td><p>1</p></td><td><p></p></td><td><p></p></td></tr><tr><td><p>2</p></td><td><p></p></td><td><p></p></td></tr><tr><td><p>3</p></td><td><p></p></td><td><p></p></td></tr></tbody></table>',
      h(2, 'Analysis'), p('What the data shows. Include calculations and sources of error.'),
      h(2, 'Conclusion'), p('Was the hypothesis supported? What did you learn?'),
    ].join(''),
  },
  {
    id: 'book', name: 'Book manuscript', group: 'Writing',
    desc: 'Standard manuscript format: Times 12, double spaced, indented paragraphs, chapters on new pages.',
    page: PAPER,
    html: [
      n('Your Name'), n('Email · Phone'), n('About 80,000 words'),
      n('&nbsp;'), n('&nbsp;'), n('&nbsp;'), n('&nbsp;'),
      c('BOOK TITLE'), c('by Your Name'),
      br,
      c('Chapter One'), n('&nbsp;'),
      n('The first paragraph of a chapter isn’t indented. Start the story here.'),
      p('Every paragraph after that is indented half an inch.'),
      c('#'),
      n('A centered # marks a scene break.'),
      br,
      c('Chapter Two'), n('&nbsp;'), n('Next chapter.'),
    ].join(''),
  },
  {
    id: 'story', name: 'Short story', group: 'Writing',
    desc: 'Manuscript format for a short story submission.',
    page: PAPER,
    html: [
      n('Your Name'), n('Email · Phone'), n('About 3,000 words'), n('&nbsp;'), n('&nbsp;'),
      c('Story Title'), c('by Your Name'), n('&nbsp;'),
      n('First paragraph, not indented.'), p('Next paragraphs are indented.'), c('#'), n('After a scene break.'),
      c('THE END'),
    ].join(''),
  },
  {
    id: 'poem', name: 'Poem / lyrics', group: 'Creative',
    desc: 'Centered, airy page for poems or song lyrics.',
    page: { font: 'Lora', size: 13, line: 1.6, indent: false, margin: 1.25, after: 4 },
    html: [blank(2), h(1, font('Title', 'Playfair Display'), true), c(col('by Your Name', C.gray)), blank(1), c(''), c(''), c(''), c('')].join(''),
  },
];

/** Fills in the date placeholders. */
export function fillTemplate(html: string, now = new Date()): string {
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return html
    .replace(/\{\{mla-date\}\}/g, `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`)
    .replace(/\{\{date\}\}/g, `${months[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`)
    .replace(/\{\{year\}\}/g, String(now.getFullYear()));
}
