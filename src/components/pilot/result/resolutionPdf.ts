import type { TFunction } from '../../../i18n';
import type { PublicResult } from '../../../services/pilot';
import { aboutTexts, creditLines, decidedText, orderText, otherWinnerText, recordDate, tieText, turnoutText } from './facts';

// The resolution as a document: black on white, one or two pages of A4, made in
// the browser.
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
}

export async function resolutionPdf({ record, result }: PublicResult, link: string, t: TFunction, lang: string): Promise<Blob> {
  const chosen = record.texts.find((d) => d.id === result.winner);
  if (!chosen) throw new Error('the record holds no text for the chosen draft');
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  doc.setProperties({ title: chosen.title, author: record.communityName });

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

  const write = (text: string, { size = 10.5, bold = false, after = 8 }: Look = {}) => {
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
          doc.text(line, PAGE.margin, y + size);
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
  const heading = (text: string) => {
    y += 10;
    // Never a heading alone at the foot of a page.
    room(60);
    write(text, { size: 13, bold: true, after: 4 });
  };

  const titleOf = (id: number) => record.texts.find((d) => d.id === id)?.title ?? '';
  write(record.communityName, { size: 10, after: 6 });
  write(chosen.title, { size: 20, bold: true, after: 12 });
  write(chosen.body);

  heading(t('pilot.result.pdf.result', 'The result'));
  write(`${turnoutText(t, result.deciding, result.eligible)}. ${t('pilot.result.fact.closed', 'Voting closed on {when}.', { when: recordDate(record.closedAt, lang) })}`, { after: 2 });
  write([decidedText(t, result), tieText(t, result)].filter(Boolean).join(' '), { after: 2 });
  write(otherWinnerText(t, result, titleOf) ?? orderText(t, result)
    ?? t('pilot.result.missing.none', 'There are no counted ballots for the other method, so there is nothing to compare.'));

  heading(t('pilot.result.fact.people', 'Who made it'));
  for (const line of creditLines(t, record, lang)) write(line, { after: 2 });

  heading(t('pilot.result.fact.about', 'What this is'));
  write(aboutTexts(t).join(' '));
  // The address stays with the line that names it.
  room(80);
  write(t('pilot.result.pdf.published', 'Published on {when}. Anyone can read the full record and count the ballots again here:', { when: recordDate(record.publishedAt, lang) }), { after: 2 });
  write(link);

  return doc.output('blob');
}
