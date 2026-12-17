// Builds a Word file from the .md chapters listed in <content_dir>/ORDER.txt.
// Usage: NODE_PATH=$(npm root -g) node build_docx.js en <content_dir> <out.docx>
// Markup: "#! " unnumbered chapter, "# " numbered chapter, "## " to "#### " headings, "- " bullets (2-space nesting), "1. " lists,
// "| a | b |" tables (first row header, "\|" literal pipe), "> " note, "!> " warning, "@@pagebreak",
// "```" fixed-width block, "![alt|pct](file.png)" image, inline **bold** and `code`.
const fs = require('fs');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell,
  WidthType, ShadingType, BorderStyle, AlignmentType, LevelFormat, Header, Footer,
  PageNumber, Bookmark, InternalHyperlink, TabStopType, PageBreak, TableLayoutType, ImageRun,
} = require('docx');

const [lang, contentDir, outFile] = process.argv.slice(2);
const T = {
  en: {
    title: 'Odoo 19 Free Modules',
    subtitle: 'Functional reference for rebuilding every module with the same behaviour',
    header: 'Custom Modules Reference',
    page: 'Page', of: 'of', contents: 'Contents', chapter: 'Ch.', module: 'Module / topic',
    tech: 'Technical name', date: 'Written: 2–4 December 2026 (from the module files in this repository)',
    contentsNote: 'Click a chapter name to jump to it. In Word you can also open View > Navigation Pane to see every heading.',
  },
}[lang];

const FONT = 'Calibri';
const MONO = 'Consolas';
const PAGE_W = 11906, PAGE_H = 16838, MARGIN = 1080;
const CONTENT_W = PAGE_W - 2 * MARGIN; // 9746
const COLOR_H = '1F3864';

// Inline parsing
function runs(text, base = {}) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(new TextRun({ text: text.slice(last, m.index), font: FONT, ...base }));
    const tok = m[0];
    if (tok.startsWith('**')) {
      out.push(...runs(tok.slice(2, -2), { ...base, bold: true }));
    } else {
      out.push(new TextRun({
        text: tok.slice(1, -1), font: MONO, size: base.size ? base.size - 2 : 19, bold: base.bold,
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F0F0F0' },
      }));
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(new TextRun({ text: text.slice(last), font: FONT, ...base }));
  return out;
}

// Tables
function splitRow(line) {
  const s = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
    if (s[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
    cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

function makeTable(rows) {
  const ncol = Math.max(...rows.map(r => r.length));
  rows = rows.map(r => { while (r.length < ncol) r.push(''); return r; });
  // Each column fits its longest word (code words are wider); the rest is shared by text length.
  const minW = [], weight = [];
  for (let c = 0; c < ncol; c++) {
    let total = 0, longest = 0;
    rows.forEach(r => {
      const raw = r[c];
      const codeWords = (raw.match(/`[^`]+`/g) || []).map(x => x.slice(1, -1));
      const plain = raw.replace(/`[^`]+`/g, ' ').replace(/\*\*/g, '');
      total += Math.min(raw.replace(/\*\*|`/g, '').length, 600);
      plain.split(/\s+/).forEach(w => { longest = Math.max(longest, w.length * 95); });
      codeWords.forEach(cw => cw.split(/\s+/).forEach(w => { longest = Math.max(longest, w.length * 112); }));
    });
    minW.push(Math.min(Math.max(longest + 200, 700), 3600));
    weight.push(Math.max(total / rows.length, 4));
  }
  let msum = minW.reduce((a, b) => a + b, 0);
  let widths;
  if (msum >= CONTENT_W) {
    widths = minW.map(w => Math.floor(w * CONTENT_W / msum));
  } else {
    const rest = CONTENT_W - msum;
    const wsum = weight.reduce((a, b) => a + b, 0);
    widths = minW.map((w, i) => Math.floor(w + rest * weight[i] / wsum));
  }
  widths[widths.length - 1] += CONTENT_W - widths.reduce((a, b) => a + b, 0);

  const border = { style: BorderStyle.SINGLE, size: 4, color: 'A6A6A6' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const trows = rows.map((r, ri) => new TableRow({
    tableHeader: ri === 0,
    cantSplit: false,
    children: r.map((cell, ci) => new TableCell({
      width: { size: widths[ci], type: WidthType.DXA },
      borders,
      shading: ri === 0 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'D9E2F3' } : undefined,
      margins: { top: 50, bottom: 50, left: 90, right: 90 },
      children: cell.split(/<br>/).map(part => new Paragraph({
        spacing: { before: 0, after: 0, line: 252 },
        children: runs(part, { size: 19, bold: ri === 0 ? true : undefined }),
      })),
    })),
  }));
  return new Table({
    width: { size: CONTENT_W, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    rows: trows,
  });
}

// Document assembly
const files = fs.readFileSync(path.join(contentDir, 'ORDER.txt'), 'utf8').split('\n').map(s => s.trim()).filter(Boolean);
const chapters = []; // {num, title, bm}
let numCounter = 0, chapNo = 0, bmNo = 0;
const body = [];

function chapterTitle(raw, numbered) {
  if (numbered) { chapNo += 1; return { text: `${chapNo}. ${raw}`, num: chapNo }; }
  return { text: raw, num: '' };
}

for (const f of files) {
  const lines = fs.readFileSync(path.join(contentDir, f), 'utf8').replace(/\r/g, '').split('\n');
  let para = [];
  let table = [];
  let numberedInstance = null;
  const flushPara = () => {
    if (para.length) {
      body.push(new Paragraph({ spacing: { after: 120 }, children: runs(para.join(' ')) }));
      para = [];
    }
  };
  const flushTable = () => {
    if (table.length) {
      body.push(makeTable(table));
      body.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
      table = [];
    }
  };
  // Fenced block: spaces kept, kept on one page.
  let code = null;
  const flushCode = () => {
    code.forEach((cl, k) => body.push(new Paragraph({
      spacing: { before: k === 0 ? 80 : 0, after: k === code.length - 1 ? 160 : 0, line: 240 },
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F4F4F4' },
      border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'A6A6A6', space: 6 } },
      indent: { left: 120 },
      keepLines: true, keepNext: k < code.length - 1,
      children: [new TextRun({ text: cl.replace(/\t/g, '    ') || ' ', font: MONO, size: 15 })],
    })));
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (code !== null) {
      if (t.startsWith('```')) { flushCode(); code = null; } else code.push(line);
      continue;
    }
    if (t.startsWith('```')) { flushPara(); flushTable(); numberedInstance = null; code = []; continue; }
    if (t.startsWith('|')) {
      flushPara(); numberedInstance = null;
      if (/^\|[\s\-:|]+\|?$/.test(t)) continue;
      table.push(splitRow(t));
      continue;
    } else flushTable();
    // A numbered list continues over blank lines and nested bullets; anything else ends it.
    if (t !== '' && !/^\s*\d+\.\s/.test(line) && !/^\s+-\s/.test(line)) numberedInstance = null;
    if (t === '') { flushPara(); continue; }
    if (t === '@@pagebreak') { flushPara(); body.push(new Paragraph({ children: [new PageBreak()] })); continue; }
    let m;
    if ((m = /^!\[(.*?)(?:\|(\d+))?\]\((.+?)\)$/.exec(t))) {
      flushPara(); numberedInstance = null;
      const buf = fs.readFileSync(path.join(contentDir, m[3]));
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      const pct = m[2] ? parseInt(m[2], 10) / 100 : 1;
      // PNGs are rendered at 192 dpi, so the display size is half the pixel size.
      let dw = Math.min(w / 2, 650 * pct), dh = dw * h / w;
      if (dh > 860) { dh = 860; dw = dh * w / h; }
      body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, keepNext: true,
        children: [new ImageRun({ type: 'png', data: buf, transformation: { width: Math.round(dw), height: Math.round(dh) },
          altText: { title: m[1], description: m[1], name: path.basename(m[3]) } })] }));
      if (m[1]) body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 },
        children: runs(m[1], { italics: true, size: 18, color: '595959' }) }));
      continue;
    }
    if ((m = /^(#!?|##|###|####)\s+(.*)$/.exec(t))) {
      flushPara();
      const mark = m[1];
      if (mark === '#' || mark === '#!') {
        const ct = chapterTitle(m[2], mark === '#');
        bmNo += 1;
        const bm = `ch${bmNo}`;
        chapters.push({ num: ct.num, title: m[2], bm });
        body.push(new Paragraph({
          heading: HeadingLevel.HEADING_1, pageBreakBefore: true,
          children: [new Bookmark({ id: bm, children: [new TextRun({ text: ct.text.replace(/`/g, ''), font: FONT })] })],
        }));
      } else {
        const lvl = { '##': HeadingLevel.HEADING_2, '###': HeadingLevel.HEADING_3, '####': HeadingLevel.HEADING_4 }[mark];
        body.push(new Paragraph({ heading: lvl, children: runs(m[2]) }));
      }
      continue;
    }
    if ((m = /^(\s*)-\s+(.*)$/.exec(line))) {
      flushPara();
      const level = Math.min(Math.floor(m[1].length / 2), 3);
      body.push(new Paragraph({ numbering: { reference: 'bullets', level }, spacing: { after: 50 }, children: runs(m[2]) }));
      continue;
    }
    if ((m = /^\s*(\d+)\.\s+(.*)$/.exec(line))) {
      flushPara();
      if (numberedInstance === null) { numCounter += 1; numberedInstance = numCounter; }
      body.push(new Paragraph({ numbering: { reference: 'numbers', level: 0, instance: numberedInstance }, spacing: { after: 50 }, children: runs(m[2]) }));
      continue;
    }
    if ((m = /^(!?>)\s?(.*)$/.exec(t))) {
      flushPara();
      const warn = m[1] === '!>';
      body.push(new Paragraph({
        spacing: { before: 80, after: 120 },
        indent: { left: 200, right: 200 },
        border: { left: { style: BorderStyle.SINGLE, size: 18, color: warn ? 'C00000' : '2E75B6', space: 8 } },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: warn ? 'FBE5E5' : 'EAF1FB' },
        children: runs(m[2]),
      }));
      continue;
    }
    para.push(t);
  }
  flushPara();
  flushTable();
}

// Cover and contents
const cover = [
  new Paragraph({ spacing: { before: 2400, after: 240 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: T.title, font: FONT, size: 44, bold: true, color: COLOR_H })] }),
  new Paragraph({ spacing: { after: 480 }, alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: T.subtitle, font: FONT, size: 28, color: '404040' })] }),
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 },
    children: [new TextRun({ text: T.date, font: FONT, size: 22, color: '595959' })] }),
];
const contents = [
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun({ text: T.contents, font: FONT })] }),
  new Paragraph({ spacing: { after: 160 }, children: runs(T.contentsNote, { italics: true, color: '595959' }) }),
];
const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' };
const cb = { top: border, bottom: border, left: border, right: border };
const cw = [800, CONTENT_W - 800];
contents.push(new Table({
  width: { size: CONTENT_W, type: WidthType.DXA }, columnWidths: cw, layout: TableLayoutType.FIXED,
  rows: [new TableRow({ tableHeader: true, children: [T.chapter, T.module].map((h, i) => new TableCell({
    width: { size: cw[i], type: WidthType.DXA }, borders: cb,
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'D9E2F3' }, margins: { top: 40, bottom: 40, left: 90, right: 90 },
    children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, font: FONT, size: 20 })] })] })) }),
  ...chapters.map(c => new TableRow({ children: [
    new TableCell({ width: { size: cw[0], type: WidthType.DXA }, borders: cb, margins: { top: 30, bottom: 30, left: 90, right: 90 },
      children: [new Paragraph({ children: [new TextRun({ text: String(c.num), font: FONT, size: 20 })] })] }),
    new TableCell({ width: { size: cw[1], type: WidthType.DXA }, borders: cb, margins: { top: 30, bottom: 30, left: 90, right: 90 },
      children: [new Paragraph({ children: [new InternalHyperlink({ anchor: c.bm, children: [
        new TextRun({ text: c.title.replace(/`/g, ''), font: FONT, size: 20, color: '1F4E79', underline: {} })] })] })] }),
  ] }))],
}));

const doc = new Document({
  creator: 'denyz427',
  title: T.title,
  styles: {
    default: { document: { run: { font: FONT, size: 22 } } },
    paragraphStyles: [
      { id: 'FooterText', name: 'Footer Text', basedOn: 'Normal', run: { font: FONT, size: 16, color: '808080' } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 34, bold: true, color: COLOR_H },
        paragraph: { spacing: { before: 0, after: 200 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 27, bold: true, color: '2E75B6' },
        paragraph: { spacing: { before: 280, after: 120 }, keepNext: true, outlineLevel: 1 } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 24, bold: true, color: '1F3864' },
        paragraph: { spacing: { before: 200, after: 80 }, keepNext: true, outlineLevel: 2 } },
      { id: 'Heading4', name: 'Heading 4', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { font: FONT, size: 22, bold: true, italics: true, color: '404040' },
        paragraph: { spacing: { before: 160, after: 60 }, keepNext: true, outlineLevel: 3 } },
    ],
  },
  numbering: {
    config: [
      { reference: 'bullets', levels: [0, 1, 2, 3].map(l => ({
        level: l, format: LevelFormat.BULLET, text: ['•', '◦', '▪', '–'][l], alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 360 + l * 360, hanging: 260 } } } })) },
      { reference: 'numbers', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 400, hanging: 300 } } } }] },
    ],
  },
  sections: [{
    properties: { page: { size: { width: PAGE_W, height: PAGE_H }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, header: 500, footer: 500 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: T.header, font: FONT, size: 16, color: '808080' })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, style: 'FooterText', children: [
      new TextRun({ text: `${T.page} `, font: FONT, size: 16, color: '808080' }),
      new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: '808080' }),
      new TextRun({ text: ` ${T.of} `, font: FONT, size: 16, color: '808080' }),
      new TextRun({ children: [PageNumber.TOTAL_PAGES], font: FONT, size: 16, color: '808080' })] })] }) },
    children: [...cover, ...contents, ...body],
  }],
});

Packer.toBuffer(doc).then(buf => { fs.writeFileSync(outFile, buf); console.log('wrote', outFile, buf.length, 'bytes;', chapters.length, 'chapters'); });
