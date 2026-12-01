// Adiantamentos de salário: registo, edição e estado (por descontar / descontado).
bootObraPage('adiantamentos', ['payroll'], async (ctx, content, obraId) => {
  const first = a => Array.isArray(a) ? a[0] : a;
  const monthName = p => {
    const [y, m] = String(p).slice(0, 10).split('-');
    const s = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const st = { month: todayISO().slice(0, 7), only: false, rows: [] };

  content.innerHTML =
    '<div class="row"><div><h1>Adiantamentos</h1><p class="sub" style="margin:0">Valores adiantados aos funcionários</p></div>' +
    '<button class="btn btn-primary" id="btn-new">Novo</button></div>' +
    '<div class="filters"><div class="field"><label for="f-month">Mês</label><input id="f-month" type="month" value="' + st.month + '"></div></div>' +
    '<label class="check"><input type="checkbox" id="f-only"> Ver só os que faltam descontar (todos os meses)</label>' +
    '<div id="sum" style="margin:10px 0"></div><div id="list" class="loading">A carregar...</div>' +
    '<p class="hint">Cada adiantamento é descontado automaticamente na primeira folha de pagamento do mês dele (ou seguinte), enquanto a folha estiver em rascunho.</p>';

  $('#f-month').addEventListener('change', e => { if (e.target.value) { st.month = e.target.value; load(); } });
  $('#f-only').addEventListener('change', e => { st.only = e.target.checked; load(); });
  $('#btn-new').addEventListener('click', openNew);
  $('#list').addEventListener('click', e => {
    const b = e.target.closest('[data-id]');
    if (b) openItem(st.rows.find(x => x.id === b.dataset.id));
  });

  async function load() {
    const list = $('#list');
    list.className = 'loading'; list.textContent = 'A carregar...';
    try {
      let q = db.from('salary_advances')
        .select('id,employee_id,amount,advance_date,notes,run_id,employees(code,full_name),payroll_runs(period,status)')
        .eq('obra_id', obraId).order('advance_date', { ascending: false }).order('id').limit(300);
      if (st.only) q = q.is('run_id', null);
      else {
        const [y, m] = st.month.split('-').map(Number);
        q = q.gte('advance_date', st.month + '-01').lte('advance_date', st.month + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0'));
      }
      const { data, error } = await q;
      if (error) throw error;
      st.rows = data; list.className = '';
      const total = data.reduce((s, r) => s + Number(r.amount), 0);
      const pend = data.filter(r => !r.run_id).reduce((s, r) => s + Number(r.amount), 0);
      $('#sum').innerHTML = '<div class="card"><div class="kv"><span>Registos</span><span>' + data.length + '</span></div>' +
        '<div class="kv"><span>Total adiantado</span><span>' + esc(fmtMoney(total)) + '</span></div>' +
        '<div class="kv" style="border:0"><span>Por descontar</span><span>' + esc(fmtMoney(pend)) + '</span></div></div>';
      list.innerHTML = data.length ? data.map(r => {
        const e = first(r.employees) || {}, run = first(r.payroll_runs);
        const b = !r.run_id ? badge('Por descontar', 'warn') : run && run.status === 'fechada' ? badge('Descontado', 'ok') : badge('Na folha (rascunho)', 'muted');
        return '<button class="item" data-id="' + esc(r.id) + '"><div class="t"><span>' + esc(e.full_name || '') + '</span>' + b + '</div><div class="s">' +
          esc(fmtDateWd(r.advance_date)) + ' · <b>' + esc(fmtMoney(r.amount)) + '</b>' + (r.notes ? ' · ' + esc(r.notes) : '') +
          (run ? ' · folha de ' + esc(monthName(run.period)) : '') + '</div></button>';
      }).join('') : '<div class="empty">Sem adiantamentos neste período.</div>';
    } catch (e) { list.className = ''; list.innerHTML = '<div class="alert alert-error">' + esc(errMsg(e)) + '</div>'; }
  }

  function openNew() {
    const m = openModal('Novo adiantamento',
      '<div id="n-msg"></div><div id="n-pick"></div>' +
      '<div class="field"><label for="n-amt">Valor (MT)</label><input id="n-amt" inputmode="decimal" placeholder="0,00"></div>' +
      '<div class="field"><label for="n-date">Data</label><input id="n-date" type="date" value="' + todayISO() + '"></div>' +
      '<div class="field"><label for="n-obs">Observação (opcional)</label><input id="n-obs"></div>' +
      '<button class="btn btn-primary btn-block" id="n-save">Registar adiantamento</button>');
    const picker = employeePicker($('#n-pick', m.el), obraId);
    $('#n-save', m.el).addEventListener('click', async () => {
      const msg = $('#n-msg', m.el), btn = $('#n-save', m.el), emp = picker.get();
      const amt = parseQty($('#n-amt', m.el).value), date = $('#n-date', m.el).value;
      const fail = t => { msg.className = 'alert alert-error'; msg.textContent = t; };
      if (!emp) return fail('Seleccione o funcionário.');
      if (!(amt > 0)) return fail('Indique um valor maior que zero.');
      if (!date) return fail('Indique a data.');
      btn.disabled = true;
      const { error } = await db.rpc('advance_add', { p_obra: obraId, p_employee: emp.id, p_amount: amt, p_date: date, p_notes: $('#n-obs', m.el).value.trim() || null });
      btn.disabled = false;
      if (error) return fail(errMsg(error));
      m.close(); toast('Adiantamento registado.'); load();
    });
  }

  function openItem(r) {
    if (!r) return;
    const e = first(r.employees) || {}, run = first(r.payroll_runs);
    const closed = !!(run && run.status === 'fechada');
    const m = openModal(e.full_name || 'Adiantamento',
      '<div class="kv"><span>Funcionário</span><span>' + esc((e.code || '') + ' · ' + (e.full_name || '')) + '</span></div>' +
      '<div class="kv"><span>Estado</span><span>' + (closed ? badge('Descontado em ' + monthName(run.period), 'ok') : r.run_id ? badge('Na folha (rascunho)', 'muted') : badge('Por descontar', 'warn')) + '</span></div>' +
      '<div id="i-msg" style="margin-top:10px"></div>' +
      (closed ? '<p class="sub">Já foi descontado numa folha fechada. Para alterar, reabra primeiro essa folha e apague o desconto.</p>' :
        '<div class="field"><label for="i-amt">Valor (MT)</label><input id="i-amt" inputmode="decimal" value="' + esc(String(Number(r.amount)).replace('.', ',')) + '"></div>' +
        '<div class="field"><label for="i-date">Data</label><input id="i-date" type="date" value="' + esc(String(r.advance_date).slice(0, 10)) + '"></div>' +
        '<div class="field"><label for="i-obs">Observação</label><input id="i-obs" value="' + esc(r.notes || '') + '"></div>' +
        '<button class="btn btn-primary btn-block" id="i-save">Guardar alterações</button>' +
        '<button class="btn btn-danger btn-block" id="i-del" style="margin-top:8px">Eliminar adiantamento</button>'));
    if (closed) return;
    const im = t => { const b = $('#i-msg', m.el); b.className = 'alert alert-error'; b.textContent = t; };
    $('#i-save', m.el).addEventListener('click', async () => {
      const amt = parseQty($('#i-amt', m.el).value), date = $('#i-date', m.el).value;
      if (!(amt > 0)) return im('Indique um valor maior que zero.');
      if (!date) return im('Indique a data.');
      const { error } = await db.rpc('advance_update', { p_id: r.id, p_amount: amt, p_date: date, p_notes: $('#i-obs', m.el).value.trim() || null });
      if (error) return im(errMsg(error));
      m.close(); toast('Adiantamento actualizado.'); load();
    });
    $('#i-del', m.el).addEventListener('click', async () => {
      if (!confirm('Eliminar este adiantamento?')) return;
      const { error } = await db.rpc('advance_delete', { p_id: r.id });
      if (error) return im(errMsg(error));
      m.close(); toast('Adiantamento eliminado.'); load();
    });
  }
  await load();
});
