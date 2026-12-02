// Gerador de PDF local, sem bibliotecas e sem internet.
// O PDF é feito só com caracteres ASCII (letras acentuadas em código octal), por isso é também
// um texto válido: na app Kodular pode seguir por WebViewString e ser gravado com o componente File.
(function (G) {
  // larguras (por 1000) dos caracteres 32..126 em Helvetica e Helvetica-Bold
  const HW = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,
    1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,
    333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const BW = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,
    975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,
    333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

  function winCode(ch) {
    const c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) return c;
    if (c >= 0xA0 && c <= 0xFF) return c;
    const map = { 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x20AC: 0x80, 0x2212: 45, 0x2192: 62 };
    if (map[c] !== undefined) return map[c];
    if (c === 9 || c === 10 || c === 13) return 32;
    return 63;
  }
  function cw(code, bold) {
    const T = bold ? BW : HW;
    if (code >= 32 && code <= 126) return T[code - 32];
    if (code >= 0xC0) {
      const b = String.fromCharCode(code).normalize('NFD')[0], bc = b.charCodeAt(0);
      if (bc >= 32 && bc <= 126 && bc !== code) return T[bc - 32];
    }
    if (code === 0x91 || code === 0x92) return 222;
    if (code === 0x93 || code === 0x94) return 333;
    if (code === 0x96) return 556;
    if (code === 0x97) return 1000;
    if (code === 0x95) return 350;
    if (code === 0xB7) return 278;
    if (code === 0xB0) return 400;
    return 556;
  }
  function tw(s, size, bold) { let w = 0; for (const ch of String(s)) w += cw(winCode(ch), bold); return w * size / 1000; }
  function pdfStr(s) {
    let o = '(';
    for (const ch of String(s)) {
      const c = winCode(ch);
      if (c === 40 || c === 41 || c === 92) o += '\\' + String.fromCharCode(c);
      else if (c < 32 || c > 126) o += '\\' + c.toString(8).padStart(3, '0');
      else o += String.fromCharCode(c);
    }
    return o + ')';
  }
  function fit(s, maxW, size, bold) {
    s = String(s);
    if (tw(s, size, bold) <= maxW) return s;
    let out = s;
    while (out.length && tw(out + '...', size, bold) > maxW) out = out.slice(0, -1);
    return out + '...';
  }
  const n = v => String(Math.round(v * 100) / 100);

  class MiniPDF {
    constructor(w, h) { this.w = w; this.h = h; this.pages = []; this.cur = null; }
    addPage() { this.cur = []; this.pages.push(this.cur); }
    // y medido a partir do topo da página
    text(x, y, s, size, bold, gray) {
      const g = gray !== undefined && gray !== null;
      this.cur.push((g ? gray + ' g ' : '') + 'BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + n(x) + ' ' + n(this.h - y) + ' Td ' + pdfStr(s) + ' Tj ET' + (g ? ' 0 g' : ''));
    }
    line(x1, y1, x2, y2, wd, gray) {
      const g = gray !== undefined && gray !== null;
      this.cur.push((g ? gray + ' G ' : '') + n(wd || 0.5) + ' w ' + n(x1) + ' ' + n(this.h - y1) + ' m ' + n(x2) + ' ' + n(this.h - y2) + ' l S' + (g ? ' 0 G' : ''));
    }
    rect(x, y, w, h, gray) {
      this.cur.push(gray + ' g ' + n(x) + ' ' + n(this.h - y - h) + ' ' + n(w) + ' ' + n(h) + ' re f 0 g');
    }
    output() {
      const N = this.pages.length, objs = [null];
      objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
      objs[2] = '<< /Type /Pages /Kids [ ' + this.pages.map((_, i) => (5 + 2 * i) + ' 0 R').join(' ') + ' ] /Count ' + N + ' >>';
      objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
      objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
      this.pages.forEach((ops, i) => {
        const content = ops.join('\n');
        objs[5 + 2 * i] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + this.w + ' ' + this.h + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + 2 * i) + ' 0 R >>';
        objs[6 + 2 * i] = '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
      });
      let out = '%PDF-1.4\n'; const offs = [];
      for (let k = 1; k < objs.length; k++) { offs[k] = out.length; out += k + ' 0 obj\n' + objs[k] + '\nendobj\n'; }
      const xref = out.length;
      out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
      for (let k = 1; k < objs.length; k++) out += String(offs[k]).padStart(10, '0') + ' 00000 n \n';
      return out + 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
    }
  }

  const looksNum = v => typeof v === 'number' || (typeof v === 'string' && /^[-−]?[\d.\s]+(,\d+)?$/.test(v.trim()));

  // Relatório em tabela (A4 horizontal), com cabeçalho repetido, linhas alternadas e "Página x de y"
  function pdfReport(o) {
    const W = 842, H = 595, M = 28, FS = 7.5, RH = 15, HH = 18;
    const pdf = new MiniPDF(W, H);
    const head = o.head, rows = o.rows, totals = o.totals || null;
    const fmt = c => c === null || c === undefined ? '' : typeof c === 'number' ? G.fmtNum(c) : String(c);
    const all = totals ? rows.concat([totals]) : rows;
    const isNum = head.map((_, ci) => {
      const vals = all.map(r => r[ci]).filter(v => v !== '' && v !== null && v !== undefined);
      return vals.length > 0 && vals.every(looksNum);
    });
    const usable = W - 2 * M;
    let widths = head.map((h, ci) => {
      let mx = tw(h, FS, true);
      for (const r of rows.slice(0, 300)) mx = Math.max(mx, tw(fmt(r[ci]), FS, false));
      if (totals) mx = Math.max(mx, tw(fmt(totals[ci]), FS, true));
      return Math.min(Math.max(mx + 10, 28), 190);
    });
    const total = widths.reduce((a, b) => a + b, 0), k = Math.min(usable / total, 1.6);
    widths = widths.map(w => w * k);

    const nRows = all.length, bottom = H - M - 14;
    const firstTop = M + 40, otherTop = M + 22;
    const perFirst = Math.max(1, Math.floor((bottom - firstTop - HH) / RH));
    const perOther = Math.max(1, Math.floor((bottom - otherTop - HH) / RH));
    const pages = nRows <= perFirst ? 1 : 1 + Math.ceil((nRows - perFirst) / perOther);

    let idx = 0;
    for (let p = 0; p < pages; p++) {
      pdf.addPage();
      let y;
      if (p === 0) {
        pdf.text(M, M + 12, o.title, 14, true, 0.1);
        if (o.subtitle) pdf.text(M, M + 26, fit(o.subtitle, usable, 8.5, false), 8.5, false, 0.35);
        y = firstTop;
      } else {
        pdf.text(M, M + 10, fit(o.title + ' (continuação)', usable, 8, true), 8, true, 0.35);
        y = otherTop;
      }
      pdf.rect(M, y, usable * (k < 1 ? 1 : widths.reduce((a, b) => a + b, 0) / usable), HH, 0.88);
      let x = M;
      head.forEach((h, ci) => {
        const t = fit(h, widths[ci] - 8, FS, true);
        pdf.text(isNum[ci] ? x + widths[ci] - 4 - tw(t, FS, true) : x + 4, y + 12, t, FS, true);
        x += widths[ci];
      });
      y += HH;
      const cap = p === 0 ? perFirst : perOther;
      if (!nRows) pdf.text(M + 4, y + 12, 'Sem registos para este período.', 9, false, 0.4);
      for (let r = 0; r < cap && idx < nRows; r++, idx++) {
        const row = all[idx], isTot = totals && idx === nRows - 1;
        if (r % 2 === 1 && !isTot) pdf.rect(M, y, widths.reduce((a, b) => a + b, 0), RH, 0.96);
        if (isTot) pdf.line(M, y, M + widths.reduce((a, b) => a + b, 0), y, 0.8, 0.3);
        let cx = M;
        head.forEach((_, ci) => {
          const t = fit(fmt(row[ci]), widths[ci] - 8, FS, !!isTot);
          pdf.text(isNum[ci] ? cx + widths[ci] - 4 - tw(t, FS, !!isTot) : cx + 4, y + RH - 4.5, t, FS, !!isTot);
          cx += widths[ci];
        });
        y += RH;
      }
      pdf.line(M, H - M - 8, W - M, H - M - 8, 0.4, 0.7);
      pdf.text(M, H - M + 2, fit(o.footer || 'Emitido pelo DONAC', usable - 120, 7.5, false), 7.5, false, 0.4);
      const pg = 'Página ' + (p + 1) + ' de ' + pages;
      pdf.text(W - M - tw(pg, 7.5, false), H - M + 2, pg, 7.5, false, 0.4);
    }
    return pdf.output();
  }

  // Recibo de vencimento (A4 vertical). Os valores já vêm formatados em texto.
  function pdfPayslip(o) {
    const W = 595, H = 842, M = 42, pdf = new MiniPDF(W, H);
    pdf.addPage();
    let y = M + 14;
    pdf.text(M, y, 'Recibo de vencimento', 18, true, 0.1); y += 20;
    pdf.text(M, y, o.obra, 11, true); y += 14;
    pdf.text(M, y, 'Mês de referência: ' + o.period, 10, false); y += 10;
    pdf.line(M, y, W - M, y, 1, 0.2); y += 20;
    pdf.text(M, y, 'Funcionário', 10, true, 0.35); y += 15;
    pdf.text(M, y, o.name + ' (' + o.code + ')', 11, true); y += 14;
    (o.info || []).forEach(t => { pdf.text(M, y, fit(t, W - 2 * M, 9.5, false), 9.5, false); y += 13; });
    y += 8;
    const section = (title, list) => {
      pdf.text(M, y, title, 10, true, 0.35); y += 8;
      list.forEach(r => {
        y += 14;
        pdf.text(M, y, r[0], 10, false);
        pdf.text(W - M - tw(r[1], 10, false), y, r[1], 10, false);
        pdf.line(M, y + 4, W - M, y + 4, 0.4, 0.8);
      });
      y += 24;
    };
    section('Abonos', o.earnings);
    section('Descontos', o.deductions);
    pdf.rect(M, y, W - 2 * M, 30, 0.9);
    pdf.text(M + 8, y + 20, 'Líquido a receber (MT)', 12, true);
    pdf.text(W - M - 8 - tw(o.net, 13, true), y + 20, o.net, 13, true);
    y += 44;
    if (o.notes) { pdf.text(M, y, fit('Nota: ' + o.notes, W - 2 * M, 9.5, false), 9.5, false); y += 16; }
    const sy = Math.max(y + 60, H - 190);
    pdf.line(M, sy, M + 210, sy, 0.8, 0.2); pdf.line(W - M - 210, sy, W - M, sy, 0.8, 0.2);
    pdf.text(M + 105 - tw('O empregador', 9, false) / 2, sy + 13, 'O empregador', 9, false);
    pdf.text(W - M - 105 - tw('O funcionário', 9, false) / 2, sy + 13, 'O funcionário', 9, false);
    pdf.text(M, H - M, o.issued, 8, false, 0.45);
    return pdf.output();
  }

  // Entrega o PDF: na app Kodular segue para os blocos (gravar e partilhar/imprimir);
  // no navegador pergunta se quer guardar ou imprimir.
  function deliverPdf(filename, pdf) {
    if (G.inKodular && G.inKodular()) {
      G.AppInventor.setWebViewString('DONAC_FILE|' + filename + '\n' + pdf);
      G.toast('PDF enviado à aplicação: ' + filename);
      return;
    }
    const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
    const m = G.openModal('PDF pronto',
      '<p class="sub">' + G.esc(filename) + '</p><div class="btn-row"><button class="btn btn-primary" id="pdf-save">Guardar PDF</button><button class="btn" id="pdf-print">Imprimir</button></div>');
    m.el.querySelector('#pdf-save').addEventListener('click', () => {
      const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    });
    m.el.querySelector('#pdf-print').addEventListener('click', () => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      f.src = url;
      f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } };
      document.body.appendChild(f);
      setTimeout(() => f.remove(), 120000);
    });
    setTimeout(() => URL.revokeObjectURL(url), 600000);
  }

  G.MiniPDF = MiniPDF; G.pdfReport = pdfReport; G.pdfPayslip = pdfPayslip; G.deliverPdf = deliverPdf;
})(typeof window !== 'undefined' ? window : globalThis);
