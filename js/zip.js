// zip.js — writes zip files in the browser (for downloads), and the two table formats inside them: CSV and Excel.

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crcUpdate = (crc, buf) => { for (let i = 0; i < buf.length; i++) crc = CRC[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8); return crc; };
const enc = new TextEncoder();

// A zip built file by file. Each file is fed as text or bytes in pieces, so a large table never sits in memory twice.
export class ZipWriter {
  constructor() { this.parts = []; this.entries = []; this.offset = 0; }
  async file(name, feed) {
    // feed(write): call write(string | Uint8Array) as often as needed; may be async
    const cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter(), chunks = [];
    const reading = (async () => { const r = cs.readable.getReader(); for (;;) { const { done, value } = await r.read(); if (done) break; chunks.push(value); } })();
    let crc = 0xffffffff, size = 0;
    const write = async data => { const b = typeof data === 'string' ? enc.encode(data) : data; crc = crcUpdate(crc, b); size += b.length; await w.write(b); };
    await feed(write);
    await w.close(); await reading;
    crc = (crc ^ 0xffffffff) >>> 0;
    const csize = chunks.reduce((a, c) => a + c.length, 0), nameB = enc.encode(name);
    if (size >= 0xffffffff || csize >= 0xffffffff || this.offset + csize >= 0xffffffff) throw new Error('This download is larger than 4 GB. Narrow the terms and try again.');
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 8, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, csize, true); lh.setUint32(22, size, true); lh.setUint16(26, nameB.length, true); lh.setUint16(28, 0, true);
    this.entries.push({ nameB, crc, csize, size, offset: this.offset });
    this.parts.push(lh.buffer, nameB, ...chunks);
    this.offset += 30 + nameB.length + csize;
  }
  blob(type = 'application/zip') {
    const cd = []; let cdSize = 0;
    for (const e of this.entries) {
      const h = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x02014b50, true); h.setUint16(4, 20, true); h.setUint16(6, 20, true); h.setUint16(8, 0x0800, true); h.setUint16(10, 8, true); h.setUint16(12, 0, true); h.setUint16(14, 0x21, true);
      h.setUint32(16, e.crc, true); h.setUint32(20, e.csize, true); h.setUint32(24, e.size, true); h.setUint16(28, e.nameB.length, true); h.setUint32(42, e.offset, true);
      cd.push(h.buffer, e.nameB); cdSize += 46 + e.nameB.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, this.entries.length, true); end.setUint16(10, this.entries.length, true); end.setUint32(12, cdSize, true); end.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...cd, end.buffer], { type });
  }
}

export const csvCell = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const csvRow = row => row.map(csvCell).join(',') + '\r\n';

// ------------------------------------------------------------------------------------------------ Excel
const XESC = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const XLSX_CELL_MAX = 32000, XLSX_ROW_MAX = 1048575;
const colName = i => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
// One row of a worksheet. Long text is cut at Excel's cell limit and marked.
export function xlsxRow(r, cells) {
  let x = `<row r="${r}">`;
  cells.forEach((v, i) => {
    if (v === null || v === undefined || v === '') return;
    if (typeof v === 'number' && isFinite(v)) x += `<c r="${colName(i)}${r}"><v>${v}</v></c>`;
    else { let s = String(v); if (s.length > XLSX_CELL_MAX) s = s.slice(0, XLSX_CELL_MAX) + ' [CUT FOR EXCEL]'; x += `<c r="${colName(i)}${r}" t="inlineStr"><is><t xml:space="preserve">${XESC(s)}</t></is></c>`; }
  });
  return x + '</row>';
}
// sheets: [{name, feed(write)}] where feed writes rows with xlsxRow. Returns a Blob.
export async function xlsx(sheets) {
  const z = new ZipWriter();
  await z.file('[Content_Types].xml', w => w(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`));
  await z.file('_rels/.rels', w => w('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'));
  await z.file('xl/workbook.xml', w => w(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${XESC(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`));
  await z.file('xl/_rels/workbook.xml.rels', w => w(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`));
  for (let i = 0; i < sheets.length; i++) {
    await z.file(`xl/worksheets/sheet${i + 1}.xml`, async w => {
      await w('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>');
      await sheets[i].feed(w);
      await w('</sheetData></worksheet>');
    });
  }
  return z.blob('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
