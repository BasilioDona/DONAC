// Folha de pagamento mensal: cálculo, ajustes, desconto de faltas, adiantamentos, fecho,
// reabertura, pagamento, mapa, recibos e resumo de um período.
bootObraPage('folha', ['payroll'], async (ctx, content, obraId) => {
  const obraName = ctx.membership.obra_name;
  const first = a => Array.isArray(a) ? a[0] : a;
  const num = v => Number(v || 0);
  const monthName = p => {
    const [y, m] = String(p).slice(0, 10).split('-');
    const s = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const dec = v => String(num(v)).replace('.', ',');

  // ---------- lista de folhas ----------
  async function showList() {
    content.innerHTML = '<div class="row"><div><h1>Folha de pagamento</h1><p class="sub" style="margin:0">Cálculo mensal dos salários</p></div>' +
      '<button class="btn btn-primary" id="btn-new">Nova folha</button></div>' +
      '<div class="btn-row" style="margin:0 0 12px"><button class="btn" id="btn-sum">Resumo de um período</button></div><div id="list" class="loading">A carregar...</div>';
    $('#btn-new').addEventListener('click', openNew);
    $('#btn-sum').addEventListener('click', openSummaryForm);
    const list = $('#list');
    try {
      const { data, error } = await db.from('payroll_runs').select('id,period,status').eq('obra_id', obraId).order('period', { ascending: false }).limit(36);
      if (error) throw error;
      list.className = '';
      list.innerHTML = data.length ? data.map(r => '<button class="item" data-id="' + esc(r.id) + '"><div class="t"><span>' + esc(monthName(r.period)) + '</span>' +
        badge(r.status === 'fechada' ? 'Fechada' : 'Rascunho', r.status === 'fechada' ? 'ok' : 'warn') + '</div></button>').join('')
        : '<div class="empty">Ainda não há folhas. Defina primeiro os salários e crie a folha do mês.</div>';
      list.onclick = e => { const b = e.target.closest('[data-id]'); if (b) showRun(b.dataset.id); };
    } catch (e) { list.className = ''; list.innerHTML = '<div class="alert alert-error">' + esc(errMsg(e)) + '</div>'; }
  }

  function openNew() {
    const now = new Date(), cur = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const m = openModal('Nova folha',
      '<div id="n-msg"></div><div class="field"><label for="n-month">Mês</label><input id="n-month" type="month" value="' + cur + '"></div>' +
      '<div class="field"><label for="n-days">Dias de trabalho no mês (para salário mensal)</label><input id="n-days" inputmode="numeric" value="26"></div>' +
      '<div class="field"><label for="n-hours">Horas de trabalho por dia</label><input id="n-hours" inputmode="decimal" value="8"></div>' +
      '<div class="field"><label for="n-mult">Multiplicador das horas extras</label><input id="n-mult" inputmode="decimal" value="1,5"></div>' +
      '<div class="field"><label for="n-inss">Desconto INSS do trabalhador (%)</label><input id="n-inss" inputmode="decimal" value="0"></div>' +
      '<p class="hint" style="margin-top:-6px">Confirme a taxa em vigor com o seu contabilista. O IRPS, se existir, lança-se em "Outros descontos" de cada funcionário.</p>' +
      '<label class="check"><input type="checkbox" id="n-late"> Descontar atrasos (minutos de atraso pagos à hora)</label>' +
      '<label class="check"><input type="checkbox" id="n-just"> Descontar também as faltas justificadas</label>' +
      '<p class="hint" style="margin:2px 0 8px">Por defeito só as faltas injustificadas são descontadas. Pode ajustar os dias de cada funcionário depois.</p>' +
      '<div class="field"><label for="n-obs">Observação (opcional)</label><input id="n-obs"></div>' +
      '<button class="btn btn-primary btn-block" id="n-go">Criar e calcular</button>');
    $('#n-go', m.el).addEventListener('click', async () => {
      const msg = $('#n-msg', m.el), btn = $('#n-go', m.el);
      const fail = t => { msg.className = 'alert alert-error'; msg.textContent = t; };
      const month = $('#n-month', m.el).value, days = parseInt($('#n-days', m.el).value, 10);
      const hours = parseQty($('#n-hours', m.el).value), mult = parseQty($('#n-mult', m.el).value), inss = parseQty($('#n-inss', m.el).value);
      if (!month) return fail('Escolha o mês.');
      if (!(days >= 1 && days <= 31) || !(hours > 0 && hours <= 24) || !(mult >= 1) || !(inss >= 0 && inss <= 100)) return fail('Verifique os valores indicados.');
      btn.disabled = true; btn.textContent = 'A calcular...';
      const { data, error } = await db.rpc('payroll_create_run', { p_obra: obraId, p_period: month + '-01', p_days_basis: days, p_hours_per_day: hours,
        p_overtime_multiplier: mult, p_inss_pct: inss, p_deduct_late: $('#n-late', m.el).checked, p_notes: $('#n-obs', m.el).value.trim() || null,
        p_deduct_justified: $('#n-just', m.el).checked });
      if (error) { fail(errMsg(error)); btn.disabled = false; btn.textContent = 'Criar e calcular'; return; }
      m.close(); showRun(data);
    });
  }

  // ---------- uma folha ----------
  async function showRun(id) {
    content.innerHTML = '<div class="loading">A carregar...</div>';
    let run, items, checks;
    try {
      const [r, i, c] = await Promise.all([
        db.from('payroll_runs').select('*').eq('id', id).eq('obra_id', obraId).single(),
        db.from('payroll_items').select('id,pay_type,rate,days_present,days_abs_just,days_abs_unjust,days_abs_pending,days_leave,overtime_hours,late_minutes,abs_days_deducted,abs_days_override,base_pay,overtime_pay,absence_deduction,late_deduction,bonus,advances,other_deductions,adj_notes,gross,inss,net,paid_at,employees(code,full_name,position)').eq('run_id', id).limit(1000),
        db.rpc('payroll_run_checks', { p_run: id })]);
      if (r.error) throw r.error; if (i.error) throw i.error; if (c.error) throw c.error;
      run = r.data; checks = c.data;
      items = i.data.sort((a, b) => ((first(a.employees) || {}).full_name || '').localeCompare((first(b.employees) || {}).full_name || '', 'pt'));
    } catch (e) {
      content.innerHTML = '<div class="alert alert-error">' + esc(errMsg(e)) + '</div><button class="btn" id="back">Voltar</button>';
      $('#back').addEventListener('click', showList); return;
    }

    const draft = run.status === 'rascunho';
    const sum = k => items.reduce((s, x) => s + num(x[k]), 0);
    const paidN = items.filter(x => x.paid_at).length;
    const emp = x => first(x.employees) || {};
    const desc = sum('absence_deduction') + sum('late_deduction');

    content.innerHTML =
      '<div class="row"><div><h1>' + esc(monthName(run.period)) + ' ' + badge(draft ? 'Rascunho' : 'Fechada', draft ? 'warn' : 'ok') + '</h1>' +
      '<p class="sub" style="margin:0">' + esc(run.days_basis + ' dias · ' + fmtNum(run.hours_per_day) + ' h/dia · horas extras x' + fmtNum(run.overtime_multiplier) +
      ' · INSS ' + fmtNum(run.inss_pct) + '%' + (run.deduct_late ? ' · desconta atrasos' : '') + (run.deduct_justified ? ' · desconta faltas justificadas' : '')) + '</p></div><button class="btn" id="back">Voltar</button></div>' +
      (draft && checks.pending_absences > 0 ? '<div class="alert alert-error">' + checks.pending_absences + ' falta(s) pendente(s) de justificação neste mês. Resolva em Faltas e recalcule antes de fechar.</div>' : '') +
      (draft && checks.without_salary > 0 ? '<div class="alert alert-error">' + checks.without_salary + ' funcionário(s) activo(s) sem salário definido não entram nesta folha.</div>' : '') +
      '<div id="msg"></div><div class="card" style="margin-bottom:12px">' +
      '<div class="kv"><span>Funcionários</span><span>' + items.length + '</span></div>' +
      '<div class="kv"><span>Vencimento base</span><span>' + esc(fmtMoney(sum('base_pay'))) + '</span></div>' +
      '<div class="kv"><span>Horas extras e bónus</span><span>' + esc(fmtMoney(sum('overtime_pay') + sum('bonus'))) + '</span></div>' +
      '<div class="kv"><span>Vencimento bruto</span><span>' + esc(fmtMoney(sum('gross'))) + '</span></div>' +
      '<div class="kv"><span>Descontos de faltas e atrasos</span><span>' + esc(fmtMoney(desc)) + '</span></div>' +
      '<div class="kv"><span>INSS</span><span>' + esc(fmtMoney(sum('inss'))) + '</span></div>' +
      '<div class="kv"><span>Adiantamentos descontados</span><span>' + esc(fmtMoney(sum('advances'))) + '</span></div>' +
      '<div class="kv"><span>Outros descontos</span><span>' + esc(fmtMoney(sum('other_deductions'))) + '</span></div>' +
      '<div class="kv" style="border:0"><span><b>Líquido a pagar</b></span><span><b>' + esc(fmtMoney(sum('net'))) + '</b></span></div>' +
      (draft ? '' : '<div class="kv" style="border:0"><span>Pagos</span><span>' + paidN + ' / ' + items.length + '</span></div>') + '</div>' +
      '<div class="btn-row" style="margin:0 0 12px">' +
      (draft ? '<button class="btn" id="b-recalc">Recalcular</button><button class="btn btn-primary" id="b-close">Fechar folha</button><button class="btn btn-danger" id="b-del">Eliminar rascunho</button>'
        : '<button class="btn btn-primary" id="b-paid">Marcar todos como pagos</button>' + (paidN === 0 ? '<button class="btn" id="b-reopen">Reabrir folha</button>' : '')) +
      '<button class="btn" id="b-csv">Mapa (CSV)</button><button class="btn" id="b-copy">Copiar mapa</button><button class="btn" id="b-print">' + 'Mapa (PDF)' + '</button></div>' +
      '<div id="rows">' + (items.length ? items.map((x, i) => '<button class="item" data-i="' + i + '"><div class="t"><span>' + esc(emp(x).full_name || '') + '</span>' +
        (x.paid_at ? badge('Pago', 'ok') : '') + '</div><div class="s">' + esc(emp(x).code || '') + ' · ' + esc(PAY_LABEL[x.pay_type] || '') + ' · presenças ' + x.days_present +
        ' · faltas ' + (x.days_abs_just + x.days_abs_unjust + x.days_abs_pending) + ' · líquido <b>' + esc(fmtMoney(x.net)) + '</b></div></button>').join('')
        : '<div class="empty">Nenhum funcionário com salário definido. Defina os salários em Salários e recalcule.</div>') + '</div>';

    const msg = (t, ok) => { const b = $('#msg'); b.className = 'alert ' + (ok ? 'alert-ok' : 'alert-error'); b.textContent = t; };
    $('#back').addEventListener('click', showList);
    $('#rows').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) openItem(items[Number(b.dataset.i)]); });

    // ----- mapa de salários -----
    const head = ['Código', 'Funcionário', 'Cargo', 'Tipo', 'Dias presentes', 'Horas extras', 'Vencimento base', 'Pagamento horas extras', 'Bónus',
      'Descontos faltas/atrasos', 'INSS', 'Adiantamentos', 'Outros descontos', 'Líquido', 'Pago'];
    const rowsNum = items.map(x => [emp(x).code || '', emp(x).full_name || '', emp(x).position || '', PAY_LABEL[x.pay_type], x.days_present, num(x.overtime_hours),
      num(x.base_pay), num(x.overtime_pay), num(x.bonus), num(x.absence_deduction) + num(x.late_deduction), num(x.inss), num(x.advances), num(x.other_deductions), num(x.net), x.paid_at ? 'Sim' : 'Não']);
    const totals = ['', 'TOTAL', '', '', sum('days_present'), sum('overtime_hours'), sum('base_pay'), sum('overtime_pay'), sum('bonus'),
      desc, sum('inss'), sum('advances'), sum('other_deductions'), sum('net'), ''];
    const fileBase = 'donac_folha_' + String(run.period).slice(0, 7);
    $('#b-csv').addEventListener('click', () => downloadCSV(fileBase + '.csv', head, rowsNum.concat([totals])));
    $('#b-copy').addEventListener('click', () => copyTable(head, rowsNum.concat([totals])));
    $('#b-print').addEventListener('click', () => {
      const money = [6, 7, 8, 9, 10, 11, 12, 13];
      const fmtRow = r => r.map((c, i) => money.includes(i) && typeof c === 'number' ? fmtMoney(c, true) : c);
      deliverPdf(fileBase + '.pdf', pdfReport({ title: 'DONAC · Mapa de salários · ' + monthName(run.period),
        subtitle: obraName + ' · valores em MT', head, rows: rowsNum.map(fmtRow), totals: fmtRow(totals),
        footer: 'Emitido em ' + fmtDate(todayISO()) + ' por ' + ctx.full_name }));
    });

    if (draft) {
      $('#b-recalc').addEventListener('click', async () => {
        const { error } = await db.rpc('payroll_recalculate', { p_run: id });
        if (error) return msg(errMsg(error)); toast('Folha recalculada.'); showRun(id);
      });
      $('#b-close').addEventListener('click', async () => {
        if (!confirm('Fechar a folha de ' + monthName(run.period) + '? Depois de fechada só pode ser alterada se a reabrir.')) return;
        const { error } = await db.rpc('payroll_close', { p_run: id });
        if (error) return msg(errMsg(error)); toast('Folha fechada.'); showRun(id);
      });
      $('#b-del').addEventListener('click', async () => {
        if (!confirm('Eliminar este rascunho? Os adiantamentos voltam a ficar por descontar.')) return;
        const { error } = await db.rpc('payroll_delete_run', { p_run: id });
        if (error) return msg(errMsg(error)); toast('Rascunho eliminado.'); showList();
      });
    } else {
      $('#b-paid').addEventListener('click', async () => {
        if (!confirm('Marcar todos os funcionários como pagos?')) return;
        const { error } = await db.rpc('payroll_mark_paid', { p_run: id, p_items: null, p_paid: true });
        if (error) return msg(errMsg(error)); toast('Pagamentos registados.'); showRun(id);
      });
      const ro = $('#b-reopen');
      if (ro) ro.addEventListener('click', async () => {
        if (!confirm('Reabrir a folha de ' + monthName(run.period) + ' para corrigir? Volta a rascunho.')) return;
        const { error } = await db.rpc('payroll_reopen', { p_run: id });
        if (error) return msg(errMsg(error)); toast('Folha reaberta.'); showRun(id);
      });
    }

    // ----- detalhe / ajustes / recibo de um funcionário -----
    function openItem(x) {
      const e = emp(x), mensal = x.pay_type === 'mensal';
      const autoDays = x.days_abs_unjust + (run.deduct_justified ? x.days_abs_just : 0);
      const kv = (l, v, neg) => '<div class="kv"><span>' + l + '</span><span>' + (neg && num(v) ? '−' : '') + esc(fmtMoney(v)) + '</span></div>';
      const m = openModal(e.full_name || '',
        '<div class="kv"><span>Cargo</span><span>' + esc(e.position || '') + '</span></div>' +
        '<div class="kv"><span>Salário</span><span>' + esc(PAY_LABEL[x.pay_type] + ' · ' + fmtMoney(x.rate)) + '</span></div>' +
        '<div class="kv"><span>Presenças / férias e licença</span><span>' + x.days_present + ' / ' + x.days_leave + '</span></div>' +
        '<div class="kv"><span>Faltas (just. / injust. / pend.)</span><span>' + x.days_abs_just + ' / ' + x.days_abs_unjust + ' / ' + x.days_abs_pending + '</span></div>' +
        (mensal ? '<div class="kv"><span>Dias de falta descontados</span><span>' + esc(fmtNum(x.abs_days_deducted)) + (x.abs_days_override !== null ? ' (definido por si)' : ' (automático)') + '</span></div>' : '') +
        '<div class="kv"><span>Horas extras / minutos de atraso</span><span>' + esc(fmtNum(x.overtime_hours)) + ' / ' + x.late_minutes + '</span></div>' +
        kv('Vencimento base', x.base_pay) + kv('Horas extras', x.overtime_pay) + kv('Bónus', x.bonus) +
        kv('Desconto por faltas', x.absence_deduction, true) + kv('Desconto por atrasos', x.late_deduction, true) +
        kv('Bruto', x.gross) + kv('INSS', x.inss, true) + kv('Adiantamentos', x.advances, true) + kv('Outros descontos', x.other_deductions, true) +
        '<div class="kv" style="border:0"><span><b>Líquido</b></span><span><b>' + esc(fmtMoney(x.net)) + '</b></span></div>' +
        (x.adj_notes ? '<div class="s" style="color:var(--muted);font-size:13px">' + esc(x.adj_notes) + '</div>' : '') +
        '<div id="i-msg" style="margin-top:10px"></div>' +
        (draft
          ? '<div class="section-title">Ajustes</div>' +
            '<p class="hint" style="margin-top:0">Os adiantamentos vêm do registo em Adiantamentos e entram sozinhos.</p>' +
            '<div class="field"><label for="a-bonus">Bónus (MT)</label><input id="a-bonus" inputmode="decimal" value="' + esc(dec(x.bonus)) + '"></div>' +
            '<div class="field"><label for="a-oth">Outros descontos, ex.: IRPS (MT)</label><input id="a-oth" inputmode="decimal" value="' + esc(dec(x.other_deductions)) + '"></div>' +
            (mensal ? '<div class="field"><label for="a-days">Dias de falta a descontar (vazio = automático: ' + esc(fmtNum(autoDays)) + ')</label><input id="a-days" inputmode="decimal" value="' +
              (x.abs_days_override === null ? '' : esc(dec(x.abs_days_override))) + '"></div>'
              : '<p class="hint">Salário diário ou à hora: os dias de falta simplesmente não são pagos.</p>') +
            '<div class="field"><label for="a-obs">Observação</label><input id="a-obs" value="' + esc(x.adj_notes || '') + '"></div>' +
            '<button class="btn btn-primary btn-block" id="a-save">Guardar ajustes</button>'
          : '<div class="btn-row"><button class="btn btn-primary" id="i-slip">' + 'Recibo (PDF)' + '</button>' +
            '<button class="btn" id="i-paid">' + (x.paid_at ? 'Desmarcar pagamento' : 'Marcar como pago') + '</button></div>'));
      const im = (t, ok) => { const b = $('#i-msg', m.el); b.className = 'alert ' + (ok ? 'alert-ok' : 'alert-error'); b.textContent = t; };
      if (draft) {
        $('#a-save', m.el).addEventListener('click', async () => {
          const b = parseQty($('#a-bonus', m.el).value || '0'), o = parseQty($('#a-oth', m.el).value || '0');
          const dEl = $('#a-days', m.el), dRaw = dEl ? dEl.value.trim() : '';
          const d = dRaw === '' ? null : parseQty(dRaw);
          if (!(b >= 0) || !(o >= 0)) return im('Os valores têm de ser números iguais ou maiores que zero.');
          if (d !== null && !(d >= 0 && d <= 31)) return im('Os dias de falta devem estar entre 0 e 31.');
          const { error } = await db.rpc('payroll_adjust', { p_item: x.id, p_bonus: b, p_other: o, p_days_override: d, p_notes: $('#a-obs', m.el).value.trim() || null });
          if (error) return im(errMsg(error));
          m.close(); toast('Ajustes guardados.'); showRun(id);
        });
      } else {
        $('#i-slip', m.el).addEventListener('click', () => deliverPdf('recibo_' + (e.code || 'func') + '_' + String(run.period).slice(0, 7) + '.pdf', payslipPdf(run, x)));
        $('#i-paid', m.el).addEventListener('click', async () => {
          const { error } = await db.rpc('payroll_mark_paid', { p_run: id, p_items: [x.id], p_paid: !x.paid_at });
          if (error) return im(errMsg(error));
          m.close(); showRun(id);
        });
      }
    }
  }

  function payslipPdf(run, x) {
    const e = first(x.employees) || {};
    const neg = v => (num(v) ? '-' : '') + fmtMoney(v, true);
    return pdfPayslip({
      obra: obraName, period: monthName(run.period), name: e.full_name || '', code: e.code || '',
      info: ['Cargo: ' + (e.position || ''), 'Salário: ' + PAY_LABEL[x.pay_type] + ' · ' + fmtMoney(x.rate),
        'Presenças: ' + x.days_present + ' · Faltas: ' + (x.days_abs_just + x.days_abs_unjust + x.days_abs_pending) +
        (x.pay_type === 'mensal' ? ' (descontadas: ' + fmtNum(x.abs_days_deducted) + ')' : '') + ' · Horas extras: ' + fmtNum(x.overtime_hours) + ' · Atrasos: ' + x.late_minutes + ' min'],
      earnings: [['Vencimento base', fmtMoney(x.base_pay, true)], ['Horas extras', fmtMoney(x.overtime_pay, true)], ['Bónus', fmtMoney(x.bonus, true)]],
      deductions: [['Faltas', neg(x.absence_deduction)], ['Atrasos', neg(x.late_deduction)], ['INSS', neg(x.inss)],
        ['Adiantamentos', neg(x.advances)], ['Outros descontos', neg(x.other_deductions)]],
      net: fmtMoney(x.net, true), notes: x.adj_notes || '', issued: 'Emitido em ' + fmtDate(todayISO()) + ' por ' + ctx.full_name });
  }

  // ---------- resumo de um período (soma de todas as folhas) ----------
  function openSummaryForm() {
    const now = new Date(), cur = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    const m = openModal('Resumo de um período',
      '<p class="sub">Soma, por funcionário, de tudo o que foi calculado nas folhas deste período.</p>' +
      '<div class="field"><label for="s-from">Do mês</label><input id="s-from" type="month" value="' + now.getFullYear() + '-01"></div>' +
      '<div class="field"><label for="s-to">Até ao mês</label><input id="s-to" type="month" value="' + cur + '"></div>' +
      '<label class="check"><input type="checkbox" id="s-dr"> Incluir folhas em rascunho</label>' +
      '<button class="btn btn-primary btn-block" id="s-go" style="margin-top:10px">Ver resumo</button>');
    $('#s-go', m.el).addEventListener('click', () => {
      const f = $('#s-from', m.el).value, t = $('#s-to', m.el).value;
      if (!f || !t || f > t) { toast('Período inválido.', 'error'); return; }
      const dr = $('#s-dr', m.el).checked; m.close(); showSummary(f, t, dr);
    });
  }

  async function showSummary(f, t, drafts) {
    content.innerHTML = '<div class="loading">A carregar...</div>';
    let data;
    try {
      const r = await db.rpc('payroll_summary', { p_obra: obraId, p_from: f + '-01', p_to: t + '-01', p_include_drafts: drafts });
      if (r.error) throw r.error; data = r.data;
    } catch (e) {
      content.innerHTML = '<div class="alert alert-error">' + esc(errMsg(e)) + '</div><button class="btn" id="back">Voltar</button>';
      $('#back').addEventListener('click', showList); return;
    }
    const sum = k => data.reduce((s, x) => s + num(x[k]), 0);
    const label = monthName(f + '-01') + ' a ' + monthName(t + '-01');
    const head = ['Código', 'Funcionário', 'Meses', 'Vencimento base', 'Horas extras', 'Bónus', 'Descontos faltas/atrasos', 'INSS', 'Adiantamentos', 'Outros descontos', 'Bruto', 'Líquido', 'Já pago'];
    const rows = data.map(x => [x.code, x.full_name, x.months, num(x.base_pay), num(x.overtime_pay), num(x.bonus), num(x.deductions), num(x.inss), num(x.advances), num(x.other_deductions), num(x.gross), num(x.net), num(x.paid)]);
    const tot = ['', 'TOTAL', '', sum('base_pay'), sum('overtime_pay'), sum('bonus'), sum('deductions'), sum('inss'), sum('advances'), sum('other_deductions'), sum('gross'), sum('net'), sum('paid')];
    content.innerHTML =
      '<div class="row"><div><h1>Resumo</h1><p class="sub" style="margin:0">' + esc(label) + (drafts ? ' · inclui rascunhos' : ' · só folhas fechadas') + '</p></div><button class="btn" id="back">Voltar</button></div>' +
      '<div class="card" style="margin-bottom:12px"><div class="kv"><span>Funcionários</span><span>' + data.length + '</span></div>' +
      '<div class="kv"><span>Vencimento bruto</span><span>' + esc(fmtMoney(sum('gross'))) + '</span></div>' +
      '<div class="kv"><span>Descontos de faltas e atrasos</span><span>' + esc(fmtMoney(sum('deductions'))) + '</span></div>' +
      '<div class="kv"><span>INSS</span><span>' + esc(fmtMoney(sum('inss'))) + '</span></div>' +
      '<div class="kv"><span>Adiantamentos</span><span>' + esc(fmtMoney(sum('advances'))) + '</span></div>' +
      '<div class="kv"><span>Outros descontos</span><span>' + esc(fmtMoney(sum('other_deductions'))) + '</span></div>' +
      '<div class="kv"><span><b>Líquido total</b></span><span><b>' + esc(fmtMoney(sum('net'))) + '</b></span></div>' +
      '<div class="kv" style="border:0"><span>Já pago</span><span>' + esc(fmtMoney(sum('paid'))) + '</span></div></div>' +
      (data.length ? '<div class="btn-row" style="margin:0 0 12px"><button class="btn" id="x-csv">Exportar (CSV)</button><button class="btn" id="x-copy">Copiar</button><button class="btn" id="x-print">' + 'PDF' + '</button></div>' : '') +
      (data.length ? data.map(x => '<div class="card" style="margin-bottom:10px"><div style="font-weight:600">' + esc(x.full_name) + ' <span style="color:var(--muted);font-weight:400">' + esc(x.code) + '</span></div>' +
        '<div class="kv"><span>Meses incluídos</span><span>' + x.months + '</span></div>' +
        '<div class="kv"><span>Bruto</span><span>' + esc(fmtMoney(x.gross)) + '</span></div>' +
        '<div class="kv"><span>Faltas e atrasos</span><span>−' + esc(fmtMoney(x.deductions)) + '</span></div>' +
        '<div class="kv"><span>INSS</span><span>−' + esc(fmtMoney(x.inss)) + '</span></div>' +
        '<div class="kv"><span>Adiantamentos</span><span>−' + esc(fmtMoney(x.advances)) + '</span></div>' +
        '<div class="kv"><span>Outros descontos</span><span>−' + esc(fmtMoney(x.other_deductions)) + '</span></div>' +
        '<div class="kv" style="border:0"><span><b>Líquido</b></span><span><b>' + esc(fmtMoney(x.net)) + '</b></span></div></div>').join('')
        : '<div class="empty">Sem folhas neste período.</div>');
    $('#back').addEventListener('click', showList);
    const base = 'donac_resumo_' + f + '_' + t;
    const cx = $('#x-csv'); if (cx) cx.addEventListener('click', () => downloadCSV(base + '.csv', head, rows.concat([tot])));
    const cc = $('#x-copy'); if (cc) cc.addEventListener('click', () => copyTable(head, rows.concat([tot])));
    const cp = $('#x-print'); if (cp) cp.addEventListener('click', () => {
      const money = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
      const fr = r => r.map((c, i) => money.includes(i) && typeof c === 'number' ? fmtMoney(c, true) : c);
      deliverPdf(base + '.pdf', pdfReport({ title: 'DONAC · Resumo de salários · ' + label, subtitle: obraName + ' · valores em MT',
        head, rows: rows.map(fr), totals: fr(tot), footer: 'Emitido em ' + fmtDate(todayISO()) + ' por ' + ctx.full_name }));
    });
  }

  await showList();
});
