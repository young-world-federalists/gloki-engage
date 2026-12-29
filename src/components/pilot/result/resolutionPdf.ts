import type { TFunction } from '../../../i18n';
import type { PublicResult } from '../../../services/pilot';
import {
  aboutTexts, byHandText, bothSupportText, cannotTellText, countriesText, creditLines, decidedText, limitTexts, orderText, otherWinnerText, recordDate,
  tieText, turnoutText, whoWroteText,
} from './facts';

// The chosen draft as a document that stands alone: what it is, the date, who
// chose it and how, and where to check. Black on white, two pages or so of A4,
// made in the browser, and only from a count this browser has confirmed.
//
// The fonts built into a PDF know Western European letters only: French and
// Swahili, but not Polish or Turkish names, Arabic or Hindi. jsPDF prints other
// letters as wrong ones without a word. A paragraph that holds any is therefore
// drawn by the browser, which has the fonts, and set line by line as pictures.

const PAGE = { width: 595.28, height: 841.89, margin: 56 };
const WIDTH = PAGE.width - 2 * PAGE.margin;
/** Pixels per point of a line drawn as a picture. */
const SHARP = 4;
const FALLBACK_FONT = 'Helvetica, Arial, "Noto Sans", sans-serif';

/** Windows-1252, the letters the built-in fonts have. */
const BUILT_IN = /^[\n\u0020-\u007e\u00a0-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/u;
const RIGHT_TO_LEFT = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u;

/** One form for each letter, and only spaces and controls the fonts know. */
const clean = (text: string): string =>
  text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u2000-\u200b\u202f\t]/g, ' ').replace(/[\u200e\u200f\u2060\ufeff]/g, '');

/** Breaks a paragraph into lines no wider than the column. */
function wrap(text: string, widthOf: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/(?<= )/)) {
    if (widthOf((line + word).trimEnd()) <= WIDTH) {
      line += word;
      continue;
    }
    if (line) lines.push(line.trimEnd());
    line = '';
    // A word wider than the column (a web address, a script without spaces) breaks where it must.
    for (const letter of word) {
      if (line && widthOf(line + letter) > WIDTH) {
        lines.push(line);
        line = '';
      }
      line += letter;
    }
  }
  if (line.trim() || lines.length === 0) lines.push(line.trimEnd());
  return lines;
}

interface Look {
  size?: number;
  bold?: boolean;
  /** Space under the paragraph, in points. */
  after?: number;
  /** An address the lines lead to. */
  href?: string;
}

export interface PdfWords {
  /** The public result's address. */
  link: string;
  /** This site's own sentence on who ran the round, or empty. */
  credit: string;
  /** The sample round's document: it says so first, in its title too. */
  sample?: boolean;
}

/** Only for a record of a publisher this site knows, with `recount.state` `matches`. */
export async function resolutionPdf({ record, result, recount }: PublicResult, { link, credit, sample }: PdfWords, t: TFunction, lang: string): Promise<Blob> {
  if (recount.state !== 'matches') throw new Error('this browser has not confirmed the count');
  const chosen = record.texts.find((d) => d.id === result.winner);
  if (!chosen) throw new Error('the record holds no text for the chosen draft');
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const mark = t('pilot.demo.pdf', 'Sample: this round, its people and its votes are invented.');
  doc.setProperties({ title: sample ? `${mark} ${chosen.title}` : chosen.title, subject: t('pilot.result.pdf.kind', 'Draft resolution'), author: record.communityName });
  // What a screen reader needs to read it aloud in the right language.
  if (lang === 'fr' || lang === 'sw') doc.setLanguage(lang);
  else doc.setLanguage('en-GB');

  const pen = document.createElement('canvas').getContext('2d');
  let y = PAGE.margin;
  const room = (height: number) => {
    if (y + height <= PAGE.height - PAGE.margin) return;
    doc.addPage();
    y = PAGE.margin;
  };

  const drawn = (line: string, font: string, size: number, leading: number, rtl: boolean) => {
    if (!pen || !line) return;
    const { canvas } = pen;
    // Setting the size clears the canvas and its settings.
    canvas.width = Math.ceil(WIDTH * SHARP);
    canvas.height = Math.ceil(leading * SHARP);
    pen.fillStyle = 'white';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.fillStyle = 'black';
    pen.font = font;
    pen.direction = rtl ? 'rtl' : 'ltr';
    pen.textAlign = rtl ? 'right' : 'left';
    pen.fillText(line, rtl ? canvas.width : 0, size * SHARP);
    doc.addImage(canvas, 'PNG', PAGE.margin, y, WIDTH, leading, undefined, 'FAST');
  };

  const write = (text: string, { size = 10.5, bold = false, after = 8, href }: Look = {}) => {
    const leading = size * 1.4;
    for (const paragraph of clean(text).split('\n')) {
      if (!paragraph.trim()) {
        y += leading / 2;
        continue;
      }
      if (BUILT_IN.test(paragraph)) {
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(size);
        for (const line of wrap(paragraph, (s) => doc.getTextWidth(s))) {
          room(leading);
          if (href) doc.textWithLink(line, PAGE.margin, y + size, { url: href });
          else doc.text(line, PAGE.margin, y + size);
          y += leading;
        }
      } else {
        if (!pen) throw new Error('this browser cannot draw the letters of this text');
        const font = `${bold ? 'bold ' : ''}${size * SHARP}px ${FALLBACK_FONT}`;
        pen.font = font;
        for (const line of wrap(paragraph, (s) => { pen.font = font; return pen.measureText(s).width / SHARP; })) {
          room(leading);
          drawn(line, font, size, leading, RIGHT_TO_LEFT.test(paragraph));
          y += leading;
        }
      }
    }
    y += after;
  };
  /** `keep`: the height that must follow on the same page, so that no heading stands alone at its foot. */
  const heading = (text: string, keep = 60) => {
    y += 10;
    room(keep);
    write(text, { size: 13, bold: true, after: 4 });
  };

  const rule = () => {
    y += 4;
    doc.setLineWidth(0.5);
    doc.line(PAGE.margin, y, PAGE.width - PAGE.margin, y);
    y += 16;
  };

  const titleOf = (id: number) => record.texts.find((d) => d.id === id)?.title ?? '';
  const sentences = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(' ');

  // What it is, whose, and when.
  if (sample) write(mark, { size: 13, bold: true, after: 10 });
  write(t('pilot.result.pdf.kind', 'Draft resolution'), { size: 13, bold: true, after: 4 });
  write(t('pilot.result.pdf.chosenBy', 'Chosen by members of {community}. Voting closed on {when}.', {
    community: record.communityName, when: recordDate(record.closedAt, lang),
  }), { after: 4 });
  write(record.title, { bold: true, after: 2 });
  if (record.brief) write(record.brief, { after: 4 });
  rule();

  write(chosen.title, { size: 20, bold: true, after: 10 });
  write(chosen.body);

  heading(t('pilot.result.pdf.how', 'How this text was chosen'));
  write(sentences(`${turnoutText(t, result.deciding, result.eligible)}.`, countriesText(t, record, result.eligible)), { after: 2 });
  write(sentences(decidedText(t, result), tieText(t, result)), { after: 2 });
  write(bothSupportText(t, result), { after: 2 });
  write(otherWinnerText(t, result, titleOf) ?? orderText(t, result)
    ?? t('pilot.result.missing.none', 'There are no counted ballots for the other method, so there is nothing to compare.'));

  heading(t('pilot.result.people.title', 'The people who made it'));
  write(sentences(t('pilot.result.pdf.writtenBy', 'Written by members of the round.'), whoWroteText(t)), { after: 4 });
  for (const line of creditLines(t, record, lang)) write(line, { after: 2 });

  heading(t('pilot.result.fact.about', 'What this is'));
  for (const line of aboutTexts(t, record, credit)) write(line, { after: 2 });
  write(sentences(
    recount.byHand
      ? `${t('pilot.result.pdf.checkedProofs', 'The browser that made this document checked the ballots again.')} ${byHandText(t, recount.byHand)}`
      : t('pilot.result.pdf.checked', 'The browser that made this document counted the ballots again and got these totals.'),
    cannotTellText(t),
  ), { after: 2 });
  write(limitTexts(t, true).join(' '));

  // The sentence and the address it announces are never on two pages.
  heading(t('pilot.result.pdf.where', 'Read and check it on the web'), 120);
  write(t('pilot.result.pdf.web', 'Published on {when}. The web page holds every draft and the full count, and is the accessible version of this document:', { when: recordDate(record.publishedAt, lang) }), { after: 2 });
  write(link, { size: 8.5, href: link });

  return doc.output('blob');
}
