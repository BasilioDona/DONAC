// Utilitarios partilhados: DOM, escape XSS, icones SVG, estrutura da aplicacao.
const $ = (sel, root = document) => root.querySelector(sel);

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 4.5 2 4.5 4.5"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/>',
  clipboard: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  logout: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
  box: '<path d="M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/>',
  entry: '<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>',
  exit: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  checks: '<path d="M4 6l2 2 3-3M4 14l2 2 3-3M12 7h8M12 15h8"/>',
  calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  file: '<path d="M7 3h7l5 5v13H7zM14 3v5h5"/>',
  refresh: '<path d="M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5"/>',
  absent: '<circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8"/>'
};

function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
}

function toast(msg, type) {
  const t = document.createElement('div');
  t.className = 'toast' + (type === 'error' ? ' error' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function showFatal(err) {
  console.error(err);
  const app = $('#app');
  if (app) app.innerHTML = '<div class="page" style="padding:20px"><div class="alert alert-error">' +
    'Ocorreu um erro ao carregar. Verifique a ligação e tente novamente.</div>' +
    '<button class="btn" onclick="location.reload()">Tentar novamente</button></div>';
}

// Desenha cabecalho + navegacao (inferior no telemovel, lateral no ecra grande).
// Devolve o elemento onde cada pagina escreve o seu conteudo.
function renderShell({ ctxLabel, menu, active, obras, current }) {
  const links = menu.map(m =>
    '<a href="' + esc(m.href) + '" class="' + (m.id === active ? 'active' : '') + '">' +
    icon(m.icon) + '<span>' + esc(m.label) + '</span></a>').join('');
  $('#app').innerHTML =
    '<header class="topbar"><span class="brand">DONAC</span>' +
    ((obras && obras.length > 1)
      ? '<button class="ctx ctx-btn" id="btn-obra" aria-label="Mudar de obra"><span>' + esc(ctxLabel) + '</span>' + icon('chevron') + '</button>'
      : '<span class="ctx">' + esc(ctxLabel) + '</span>') +
    '<button class="icon-btn" id="btn-logout" aria-label="Terminar sessão">' + icon('logout') + '</button></header>' +
    '<nav class="nav">' + links + '</nav>' +
    '<main><div class="page" id="content"></div></main>';
  $('#btn-logout').addEventListener('click', signOut);
  const bo = $('#btn-obra');
  if (bo) bo.addEventListener('click', () => openObraSwitcher(obras, current));
  return $('#content');
}

// ---- Fase 2: icones e ajudantes ----
ICONS.key = '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>';
ICONS.close = '<path d="M6 6l12 12M18 6L6 18"/>';

function openModal(title, html) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = '<div class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h2>' + esc(title) +
    '</h2><button class="icon-btn dark" data-close aria-label="Fechar">' + icon('close') +
    '</button></div><div class="modal-body">' + html + '</div></div>';
  document.body.appendChild(back);
  const close = () => back.remove();
  back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  return { el: back, body: back.querySelector('.modal-body'), close };
}

function errMsg(e) {
  if (!e) return 'Erro desconhecido.';
  if (e.code === '23505') return 'Já existe um registo com estes dados.';
  if (e.code === '23503') return 'Operação bloqueada por dados relacionados.';
  return e.message || 'Falha na operação.';
}

function fmtDate(d) {
  if (!d) return '—';
  const p = String(d).slice(0, 10).split('-');
  return p[2] + '/' + p[1] + '/' + p[0];
}

function badge(text, cls) { return '<span class="badge ' + (cls || '') + '">' + esc(text) + '</span>'; }

function randomPassword(len) {
  const cs = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const a = new Uint32Array(len || 12);
  crypto.getRandomValues(a);
  return Array.from(a, x => cs[x % cs.length]).join('');
}

// ---- Fase 3 ----
function fmtNum(n) {
  if (n === null || n === undefined) return '—';
  return Number(n).toLocaleString('pt-PT', { maximumFractionDigits: 3 });
}
function parseQty(v) {
  const n = parseFloat(String(v || '').trim().replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}
function todayISO() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

// ---- Fase 4 ----
ICONS.home = '<path d="M4 20h16M6 20V9l6-5 6 5v11M10 20v-5h4v5"/>';

// ---- Fase 5 ----
ICONS.alert = '<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>';

function csvCell(v) {
  if (v === null || v === undefined) return '""';
  let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  if (/^[=+@]/.test(s) || /^-[^0-9.,\s]/.test(s)) s = "'" + s;   // evita fórmulas no Excel
  return '"' + s.replace(/"/g, '""') + '"';
}
// Guardar ficheiros: no navegador descarrega normalmente; dentro da app Kodular (WebViewer não
// suporta blob nem impressão) envia o conteúdo à app através de WebViewString.
function inKodular() { return !!(window.AppInventor && typeof window.AppInventor.setWebViewString === 'function'); }
function isAppWebView() { return inKodular() || /; wv\)/.test(navigator.userAgent); }

function saveTextFile(filename, content, mime) {
  if (inKodular()) {
    window.AppInventor.setWebViewString('DONAC_FILE|' + filename + '\n' + content);
    toast('Ficheiro enviado à aplicação: ' + filename);
    return;
  }
  const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function downloadCSV(filename, head, rows) {
  const body = [head].concat(rows).map(r => r.map(csvCell).join(';')).join('\r\n');
  saveTextFile(filename, '\ufeff' + body, 'text/csv;charset=utf-8');
}

async function copyText(text) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* tenta o método antigo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch (e) { return false; }
}

async function copyTable(head, rows) {
  const tsv = [head].concat(rows).map(r => r.map(c => String(c === null || c === undefined ? '' : c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
  const ok = await copyText(tsv);
  toast(ok ? 'Copiado. Cole no WhatsApp, Notas ou Excel.' : 'Não foi possível copiar.', ok ? undefined : 'error');
}

// Documento HTML autónomo do relatório (abre em qualquer navegador e imprime/guarda como PDF)
function reportHtml(title, subtitle, head, rows) {
  const e = esc;
  return '<!DOCTYPE html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + e(title) + '</title><style>body{font-family:Arial,sans-serif;margin:16px;color:#111}h1{font-size:18px;margin:0 0 4px;color:#0b2a4a}' +
    'p{font-size:12px;margin:0 0 12px;color:#444}.w{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:12px}' +
    'th,td{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#e8edf3}button{margin-bottom:12px;padding:10px 16px;font-size:15px}' +
    '@media print{button{display:none}}</style></head><body><button onclick="window.print()">Imprimir / Guardar como PDF</button>' +
    '<h1>' + e(title) + '</h1><p>' + e(subtitle) + '</p><div class="w"><table><thead><tr>' + head.map(h => '<th>' + e(h) + '</th>').join('') +
    '</tr></thead><tbody>' + rows.map(r => '<tr>' + r.map(c => '<td>' + e(typeof c === 'number' ? fmtNum(c) : c) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div></body></html>';
}

// ---- Ajustes: chamada à Edge Function (partilhada) ----
async function callAdmin(body) {
  const { data, error } = await db.functions.invoke('admin-users', { body });
  if (error) {
    let msg = 'Falha na operação. Verifique se a função admin-users está publicada.';
    const status = error.context && error.context.status;
    let known = false;
    try {
      const j = await error.context.json();
      if (j && j.error) { msg = j.error; known = true; }
      else { const t = j && (j.message || j.msg); if (t) msg = t; }
    } catch (_) {}
    if (!known && status) msg += ' (código ' + status + ')';
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  // Só é sucesso se a função confirmar. Evita falsos sucessos (ex.: função com código errado).
  if (!data || data.ok !== true) throw new Error('Resposta inesperada da função admin-users. Verifique se o código publicado é o do ficheiro admin-users_index.ts.');
  return data;
}

// ---- Animações: números que contam até ao valor (respeita 'reduzir movimento') ----
function runCountUps(root) {
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  (root || document).querySelectorAll('[data-count]').forEach(el => {
    const to = Number(el.dataset.count);
    if (!Number.isFinite(to)) return;
    if (reduce || to === 0) { el.textContent = fmtNum(to); return; }
    const t0 = performance.now(), dur = 700;
    const step = t => {
      const p = Math.min(1, (t - t0) / dur);
      el.textContent = fmtNum(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ---- Salários ----
ICONS.cash = '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>';
function fmtMoney(n, noUnit) {
  const s = Number(n || 0).toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return noUnit ? s : s + ' MT';
}

// Tipos de salário (partilhado por Salários e Folha)
const PAY_LABEL = { mensal: 'Mensal', diario: 'Diário', hora: 'Por hora' };
const PAY_UNIT = { mensal: 'por mês', diario: 'por dia', hora: 'por hora' };


// ---- Ajustes 2: dia da semana, troca de obra, eliminação definitiva ----
ICONS.chevron = '<path d="M6 9l6 6 6-6"/>';

function weekdayName(d, short) {
  const p = String(d).slice(0, 10).split('-').map(Number);
  const n = new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('pt-PT', { weekday: short ? 'short' : 'long' });
  return n.charAt(0).toUpperCase() + n.slice(1).replace('.', '');
}
function fmtDateWd(d) { return d ? weekdayName(d, true) + ', ' + fmtDate(d) : '—'; }

function openObraSwitcher(obras, current) {
  const m = openModal('Mudar de obra', '<p class="sub">Escolha a obra em que quer trabalhar.</p>' + obras.map(o => {
    const ok = o.obra_status === 'ativa', cur = o.obra_id === current;
    return '<button class="item" data-o="' + esc(o.obra_id) + '"' + (ok ? '' : ' disabled style="opacity:.55"') + '><div class="t"><span>' + esc(o.obra_name) + '</span>' +
      (cur ? badge('Actual', 'ok') : (ok ? '' : badge('Não activa', 'muted'))) + '</div><div class="s">' + esc(o.obra_code || '') + '</div></button>';
  }).join(''));
  m.el.addEventListener('click', e => {
    const b = e.target.closest('[data-o]');
    if (!b || b.disabled) return;
    if (b.dataset.o === current) { m.close(); return; }
    switchObra(b.dataset.o);
  });
}

// Janela padrão de eliminação definitiva: motivo obrigatório + escrever ELIMINAR
function openDeleteModal(opts) {
  const m = openModal(opts.title || 'Eliminar definitivamente',
    '<div class="alert alert-error">' + esc(opts.warning || 'Esta acção não pode ser desfeita.') + '</div><div id="d-msg"></div>' +
    '<div class="field"><label for="d-why">Motivo (obrigatório)</label><textarea id="d-why"></textarea></div>' +
    '<div class="field"><label for="d-conf">Escreva ELIMINAR para confirmar</label><input id="d-conf" autocomplete="off"></div>' +
    '<button class="btn btn-danger btn-block" id="d-go">Eliminar definitivamente</button>');
  $('#d-go', m.el).addEventListener('click', async () => {
    const msg = $('#d-msg', m.el), btn = $('#d-go', m.el), why = $('#d-why', m.el).value.trim();
    const fail = t => { msg.className = 'alert alert-error'; msg.textContent = t; };
    if (!why) return fail('Indique o motivo.');
    if ($('#d-conf', m.el).value.trim() !== 'ELIMINAR') return fail('Escreva ELIMINAR para confirmar.');
    btn.disabled = true; btn.textContent = 'A eliminar...';
    try { await opts.run(why); m.close(); }
    catch (e) { fail(errMsg(e)); btn.disabled = false; btn.textContent = 'Eliminar definitivamente'; }
  });
  return m;
}
