'use strict';
/* Resumo do dia, cobranças que se repetem, alertas de lançamento estranho, calendário de contas,
   dívidas com simulador, patrimônio, etiquetas, relatório em PDF e importação de extrato OFX.
   Tudo calculado no aparelho, sem IA. Usa as funções de app.js, parse.js e insights.js. */

const LS_DIGEST = 'caderneta.resumo-dia';
const baseName = d => plain(d).replace(/\s*\(\d+\/\d+\)$/, '').replace(/#\S+/g, '').replace(/\s+/g, ' ').trim();
const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2)) : 0; };

/* ---------- cobranças que se repetem ---------- */
function recurring() {
  const cur = curYm(), from = addMonths(cur, -4) + '-01', t0 = todayStr(), groups = new Map();
  for (const t of S.tx) {
    if (t.type !== 'out' || t.bill || t.pn || t.date < from || t.date > t0) continue;
    const k = baseName(t.desc); if (!k) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  const billNames = S.bills.map(b => plain(b.name)), out = [];
  for (const [k, list] of groups) {
    const months = Array.from(new Set(list.map(t => t.date.slice(0, 7)))).sort();
    if (months.length < 2 || (months.length === 2 && months[1] !== addMonths(months[0], 1))) continue;
    if (list.length / months.length > 1.5) continue;
    const vals = list.map(t => t.cents), med = median(vals);
    const spread = (Math.max.apply(null, vals) - Math.min.apply(null, vals)) / med;
    if (months.length >= 3 ? spread > 0.35 : spread > 0.05) continue;
    if (billNames.some(n => n === k || (n.length >= 4 && k.indexOf(n) >= 0) || (k.length >= 4 && n.indexOf(k) >= 0))) continue;
    const sorted = list.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0), last = sorted[sorted.length - 1], prev = sorted[sorted.length - 2];
    out.push({ key: k, name: last.desc.replace(/\s*#\S+/g, '').trim() || last.desc, cents: last.cents, prev: prev.cents, day: median(list.map(dayOf)), cat: last.cat, n: months.length,
      changed: last.date.slice(0, 7) !== prev.date.slice(0, 7) && Math.abs(last.cents - prev.cents) / prev.cents > 0.03 });
  }
  return out.sort((a, b) => b.cents - a.cents).slice(0, 8);
}
let linkKey = null;
function billFrom(r) {
  openBill(null);
  $('#b-name').value = r.name.slice(0, 40); $('#b-amount').value = toInput(r.cents); $('#b-day').value = r.day;
  if (CATS_OUT.indexOf(r.cat) >= 0) $('#b-cat').value = r.cat;
  linkKey = r.key;
}
/* a conta criada a partir de um gasto repetido já nasce paga no mês em que o gasto foi lançado */
$('#form-bill').addEventListener('submit', () => {
  const key = linkKey, name = plain($('#b-name').value.trim()); linkKey = null;
  if (!key) return;
  setTimeout(async () => {
    const b = S.bills.find(x => plain(x.name) === name); if (!b) return;
    const ym = b.rec ? (b.from > curYm() ? b.from : curYm()) : b.ym;
    const t = monthTx(ym).find(x => x.type === 'out' && !x.bill && baseName(x.desc) === key);
    if (t && !S.tx.some(x => x.bill === b.id && x.billYm === ym)) { try { await store.saveTx(Object.assign({}, t, { bill: b.id, billYm: ym })); render(); } catch (e) {} }
  }, 500);
});
function recurringSection() {
  const list = recurring();
  if (!list.length) return null;
  const sec = h('section', { class: 'sec' }, h('h2', { text: 'Cobranças que se repetem' }),
    h('p', { class: 'muted', text: 'Encontrei estes gastos se repetindo todo mês no seu histórico. Como conta a pagar, eu aviso antes do vencimento e eles entram na projeção.' }));
  for (const r of list) {
    sec.append(h('div', { class: 'item' },
      h('div', { class: 'item-main' }, h('b', { text: r.name }),
        h('span', { class: 'sub', text: 'por volta do dia ' + r.day + ' · ' + brl(r.cents * 12) + ' por ano' }),
        r.changed ? h('span', { class: 'sub warn', text: (r.cents > r.prev ? 'Subiu' : 'Baixou') + ' de ' + brl(r.prev) + ' para ' + brl(r.cents) }) : null),
      h('span', { class: 'amt', text: brl(r.cents) }),
      h('button', { type: 'button', class: 'btn sm ghost', text: 'Virar conta', onclick: () => billFrom(r) })));
  }
  return sec;
}

/* ---------- lançamentos repetidos ou fora do padrão ---------- */
function anomalies() {
  const t0 = todayStr(), d = new Date(); d.setDate(d.getDate() - 7);
  const from = ymd(d), ok = new Set(S.extras.ok), out = [], seen = new Set();
  const recent = S.tx.filter(t => t.type === 'out' && t.date >= from && t.date <= t0 && !ok.has(t.id));
  if (!recent.length) return out;
  /* agrupa as saídas por nome uma vez só: com um ano de extrato importado, comparar tudo com tudo trava o celular */
  const byName = new Map();
  for (const x of S.tx) { if (x.type !== 'out') continue; const k = baseName(x.desc); let a = byName.get(k); if (!a) byName.set(k, a = []); a.push(x); }
  for (const t of recent) {
    if (seen.has(t.id)) continue;
    const k = baseName(t.desc), group = byName.get(k) || [];
    if (!t.pn && !t.bill) {
      const same = group.filter(x => x.id !== t.id && x.date === t.date && x.cents === t.cents && !x.pn && !ok.has(x.id));
      if (same.length) {
        seen.add(t.id); same.forEach(x => seen.add(x.id));
        out.push({ ids: [t.id].concat(same.map(x => x.id)), tx: t, text: t.desc + ' de ' + brl(t.cents) + ' aparece ' + (same.length + 1) + ' vezes em ' + fmtDay(t.date) + '. Pode ser lançamento repetido.' });
        continue;
      }
    }
    const prior = group.filter(x => x.date < t.date).map(x => x.cents);
    if (prior.length >= 3) {
      const m = median(prior);
      if (t.cents > m * 2.5 && t.cents - m >= 2000) out.push({ ids: [t.id], tx: t, text: t.desc + ' veio ' + brl(t.cents) + ' em ' + fmtDay(t.date) + '; costuma ser perto de ' + brl(m) + '.' });
    }
  }
  return out.slice(0, 4);
}

/* ---------- resumo do dia, no fim da conversa ---------- */
function digestItems() {
  const cur = curYm(), items = [];
  for (const b of billsFor(cur)) {
    if (b.paid) continue;
    const s = dueStatus(b);
    if (s.urgent) items.push({ text: b.name + ' (' + brl(b.open) + '): ' + (s.text === 'atrasada' ? 'está atrasada' : s.text) + '.', go: true, cls: s.cls });
  }
  for (const c of Object.keys(S.limits)) {
    const li = limInfo(c, cur), v = catSpent(cur, c);
    if (!li) continue;
    const pct = li.lim > 0 ? v / li.lim * 100 : (v > 0 ? 100 : 0);
    if (pct >= 100) items.push({ text: c + ' passou do limite: ' + brl(v) + ' de ' + brl(li.lim) + (li.carry < 0 ? ' (já descontado o que passou em ' + mesNome(addMonths(cur, -1)) + ')' : '') + '.', cls: 'late' });
    else if (pct >= 80) items.push({ text: c + ' está em ' + Math.round(pct) + '% do limite.', cls: 'soon' });
  }
  for (const a of anomalies()) items.push({ text: a.text, ok: a.ids, tx: a.tx });
  for (const r of recurring()) if (r.changed && r.cents > r.prev) items.push({ text: r.name + ' subiu de ' + brl(r.prev) + ' para ' + brl(r.cents) + '.' });
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yd = ymd(y); let ys = 0, yn = 0;
  for (const t of S.tx) if (t.type === 'out' && t.date === yd) { ys += t.cents; yn++; }
  if (yn) items.push({ text: 'Ontem você gastou ' + brl(ys) + ' em ' + plural(yn, 'lançamento', 'lançamentos') + '.' });
  return items;
}
function digestEl() {
  if (!S.tx.length || S.status !== 'ready') return null;
  let seen = ''; try { seen = localStorage.getItem(LS_DIGEST) || ''; } catch (e) {}
  if (seen === todayStr()) return null;
  const items = digestItems();
  if (!items.length) return null;
  const ul = h('ul', { class: 'digest-list' }, items.map(it => h('li', {},
    h('span', { class: it.cls ? 'st ' + it.cls : '', text: it.text }),
    it.ok ? h('span', { class: 'msg-actions' },
      h('button', { type: 'button', class: 'link-btn', text: 'Ver lançamento', onclick: () => openTx(it.tx) }),
      h('button', { type: 'button', class: 'link-btn', text: 'Está certo', onclick: async () => { S.extras.ok = S.extras.ok.concat(it.ok).slice(-200); try { await store.saveExtras(); } catch (e) {} render(); } })) : null)));
  return h('div', { class: 'msg bot digest' }, h('b', { text: 'Resumo de hoje' }), ul,
    h('div', { class: 'msg-actions' },
      items.some(i => i.go) ? h('button', { type: 'button', class: 'link-btn', text: 'Ver contas', onclick: () => setView('planos') }) : null,
      h('button', { type: 'button', class: 'link-btn', text: 'Entendi', onclick: () => { try { localStorage.setItem(LS_DIGEST, todayStr()); } catch (e) {} renderChat(false); } })));
}

/* ---------- calendário de contas ---------- */
function billCalendar(ym) {
  const items = billsFor(ym);
  if (!items.length) return null;
  const n = daysIn(ym), first = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).getDay(), by = {};
  for (const it of items) { const d = Number(it.due.slice(8)); (by[d] = by[d] || []).push(it); }
  const read = h('p', { class: 'chart-read', text: 'Toque em um dia marcado para ver o que vence.' });
  const grid = h('div', { class: 'cal', role: 'group', 'aria-label': 'Calendário de contas de ' + mesNome(ym) });
  for (const d of ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']) grid.append(h('span', { class: 'cal-h', 'aria-hidden': 'true', text: d }));
  for (let i = 0; i < first; i++) grid.append(h('span', {}));
  const today = ym === curYm() ? new Date().getDate() : 0;
  for (let d = 1; d <= n; d++) {
    const list = by[d];
    if (!list) { grid.append(h('span', { class: 'cal-d' + (d === today ? ' today' : ''), text: String(d) })); continue; }
    const sts = list.map(dueStatus), cls = sts.some(s => s.cls === 'late') ? 'late' : sts.every(s => s.cls === 'ok') ? 'ok' : 'soon';
    const txt = 'Dia ' + d + ': ' + list.map((it, i) => it.name + ' ' + brl(it.paid ? it.cents : it.open) + ' (' + sts[i].text + ')').join('; ') + '.';
    grid.append(h('button', { type: 'button', class: 'cal-d has ' + cls + (d === today ? ' today' : ''), 'aria-label': txt, onclick: () => { read.textContent = txt; } },
      h('span', { text: String(d) }), h('i', { text: cls === 'ok' ? '✓' : cls === 'late' ? '!' : String(list.length) })));
  }
  return h('section', { class: 'sec' }, h('h2', { text: 'Calendário de ' + mesNome(ym) }), grid,
    h('div', { class: 'legend' }, h('span', { class: 'lg cal-ok', text: '✓ paga' }), h('span', { class: 'lg cal-soon', text: 'a pagar (quantas)' }), h('span', { class: 'lg cal-late', text: '! atrasada' })), read);
}

/* ---------- ficha genérica (dívida, investimento) ---------- */
let xCfg = null;
function openX(cfg) {
  xCfg = cfg; $('#x-title').textContent = cfg.title;
  const box = $('#x-fields'); box.replaceChildren();
  if (cfg.help) box.append(h('p', { text: cfg.help }));
  for (const f of cfg.fields) {
    let ctl;
    if (f.options) { ctl = h('select', { id: 'x-' + f.id }); fillSelect(ctl, f.options, f.value); }
    else ctl = h('input', { id: 'x-' + f.id, autocomplete: 'off', inputmode: f.money ? 'decimal' : null, maxlength: f.max || null, placeholder: f.ph || '', value: f.value == null ? '' : f.value });
    box.append(h('div', { class: 'field' }, h('label', { for: 'x-' + f.id, text: f.label }), ctl));
  }
  const del = $('#x-del'); del.hidden = !cfg.onDelete; del.textContent = cfg.delText || 'Apagar';
  showErr('x-err', ''); showSheet('sheet-x');
}
$('#form-x').addEventListener('submit', async e => {
  e.preventDefault();
  if (!xCfg) return;
  if (!canWrite()) return showErr('x-err', 'Sem acesso aos seus dados agora.');
  const v = {}; for (const f of xCfg.fields) v[f.id] = $('#x-' + f.id).value.trim();
  try { const err = await xCfg.onSave(v); if (err) return showErr('x-err', err); } catch (x) { return showErr('x-err', 'Não consegui salvar. Tente de novo.'); }
  closeSheets(); render(); toast('Salvo');
});
$('#x-del').addEventListener('click', async () => {
  if (!xCfg || !xCfg.onDelete) return;
  try { await xCfg.onDelete(); } catch (e) { return showErr('x-err', 'Não consegui apagar. Tente de novo.'); }
  closeSheets(); render(); toast('Apagado');
});

/* ---------- dívidas com simulador de quitação ---------- */
function payoff(bal, rate, pay) {
  let b = bal, months = 0, interest = 0;
  while (b > 0 && months < 600) {
    const j = Math.round(b * rate / 100);
    if (pay <= j) return null;
    interest += j; b = b + j - pay; months++;
  }
  return b > 0 ? null : { months, interest };
}
function openDebt(d) {
  openX({ title: d ? 'Editar dívida' : 'Nova dívida', help: 'Informe quanto falta pagar hoje, os juros ao mês e quanto você paga por mês. Os juros estão no contrato ou no aplicativo do banco.',
    fields: [
      { id: 'name', label: 'Nome', value: d ? d.name : '', ph: 'Empréstimo, financiamento…', max: 40 },
      { id: 'bal', label: 'Quanto falta pagar (R$)', money: true, value: d ? toInput(d.bal) : '', ph: '0,00' },
      { id: 'rate', label: 'Juros ao mês (%)', money: true, value: d ? String(d.rate).replace('.', ',') : '', ph: '2,5' },
      { id: 'pay', label: 'Parcela por mês (R$)', money: true, value: d ? toInput(d.pay) : '', ph: '0,00' }],
    onSave: async v => {
      const bal = parseBRL(v.bal), rate = v.rate ? Number(v.rate.replace(',', '.')) : 0, pay = parseBRL(v.pay);
      if (!v.name) return 'Dê um nome para a dívida.';
      if (!isFinite(bal) || bal <= 0) return 'Informe quanto falta pagar.';
      if (!isFinite(rate) || rate < 0 || rate > 30) return 'Os juros ao mês vão de 0 a 30%.';
      if (!isFinite(pay) || pay <= 0) return 'Informe a parcela por mês.';
      const x = { id: d ? d.id : uid(), name: v.name.slice(0, 40), bal: Math.round(bal * 100), rate, pay: Math.round(pay * 100) };
      S.extras.debts = S.extras.debts.filter(y => y.id !== x.id).concat([x]);
      await store.saveExtras(); return null;
    },
    onDelete: d ? async () => { S.extras.debts = S.extras.debts.filter(y => y.id !== d.id); await store.saveExtras(); } : null, delText: 'Apagar dívida' });
}
let debtPaying = null;
function payDebt(d) {
  debtPaying = { id: d.id, n: S.tx.length };
  openTx(null, { type: 'out', cents: d.pay, desc: d.name, cat: 'Dívidas', w: 'main', date: todayStr() });
}
for (const b of document.querySelectorAll('#sheet-tx [data-close]')) b.addEventListener('click', () => { debtPaying = null; });
/* pagamento registrado: os juros do mês entram e a parcela sai do saldo da dívida */
$('#form-tx').addEventListener('submit', () => {
  const p = debtPaying; debtPaying = null;
  if (!p) return;
  setTimeout(async () => {
    const d = S.extras.debts.find(x => x.id === p.id);
    if (!d || S.tx.length <= p.n) return;
    const t = S.tx.slice().sort((a, b) => a.created < b.created ? 1 : -1)[0];
    if (!t || t.type !== 'out' || t.desc !== d.name) return;
    d.bal = Math.max(0, d.bal + Math.round(d.bal * d.rate / 100) - t.cents);
    try { await store.saveExtras(); } catch (e) {}
    render(); toast('Saldo da dívida atualizado: ' + brl(d.bal));
  }, 600);
});
function debtsSection() {
  const sec = h('section', { class: 'sec' }, h('h2', { text: 'Dívidas' })), ds = S.extras.debts;
  if (!ds.length) sec.append(h('p', { class: 'muted', text: 'Cadastre empréstimos, financiamentos ou o rotativo do cartão para ver em quanto tempo quita e quanto paga de juros.' }));
  const when = k => { const m = addMonths(curYm(), k); return mesNome(m) + ' de ' + m.slice(0, 4); };
  for (const d of ds) {
    const base = payoff(d.bal, d.rate, d.pay), out = h('span', { class: 'sub', role: 'status' });
    const extra = h('input', { inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'aria-label': 'Valor a mais por mês em ' + d.name });
    extra.addEventListener('input', () => {
      const v = parseBRL(extra.value), add = isFinite(v) && v > 0 ? Math.round(v * 100) : 0;
      if (!add) { out.textContent = ''; return; }
      const p = payoff(d.bal, d.rate, d.pay + add);
      out.textContent = !p ? 'Mesmo assim a parcela não cobre os juros.'
        : !base ? 'Com ' + brl(d.pay + add) + ' por mês você quita em ' + plural(p.months, 'mês', 'meses') + ' e paga ' + brl(p.interest) + ' de juros.'
        : base.months === p.months ? 'Termina no mesmo mês, com ' + brl(base.interest - p.interest) + ' a menos de juros.'
        : 'Quita ' + plural(base.months - p.months, 'mês', 'meses') + ' antes, em ' + when(p.months) + ', e economiza ' + brl(base.interest - p.interest) + ' de juros.';
    });
    sec.append(h('div', { class: 'item debt' },
      h('button', { type: 'button', class: 'item-main as-btn', 'aria-label': 'Editar ' + d.name, onclick: () => openDebt(d) },
        h('b', { text: d.name }),
        h('span', { class: 'sub', text: brl(d.pay) + ' por mês · juros de ' + String(d.rate).replace('.', ',') + '% ao mês' }),
        h('span', { class: 'sub' + (base ? '' : ' over'), text: base ? 'Quita em ' + plural(base.months, 'mês', 'meses') + ' (' + when(base.months) + '), pagando ' + brl(base.interest) + ' de juros.' : 'A parcela não cobre os juros: a dívida só cresce. Aumente a parcela ou renegocie.' })),
      h('span', { class: 'amt out', text: brl(d.bal) }),
      h('label', { class: 'sim' }, h('span', { text: 'E se pagar a mais por mês? R$' }), extra), out,
      h('div', { class: 'msg-actions' }, h('button', { type: 'button', class: 'link-btn', text: 'Registrar pagamento', onclick: () => payDebt(d) }))));
  }
  sec.append(h('div', {}, h('button', { type: 'button', class: 'btn sm ghost', text: 'Nova dívida', onclick: () => openDebt(null) })));
  return sec;
}

/* ---------- patrimônio ---------- */
function openAsset(a) {
  openX({ title: a ? 'Editar investimento ou bem' : 'Novo investimento ou bem', help: 'Informe o valor de hoje. Atualize quando ele mudar: a Caderneta não busca cotações.',
    fields: [
      { id: 'name', label: 'Nome', value: a ? a.name : '', ph: 'Poupança, Tesouro, carro…', max: 40 },
      { id: 'cents', label: 'Valor hoje (R$)', money: true, value: a ? toInput(a.cents) : '', ph: '0,00' },
      { id: 'kind', label: 'Tipo', value: a ? a.kind : 'invest', options: [{ v: 'invest', t: 'Investimento' }, { v: 'bem', t: 'Bem (carro, imóvel…)' }] }],
    onSave: async v => {
      const val = parseBRL(v.cents);
      if (!v.name) return 'Dê um nome, como Poupança ou Carro.';
      if (!isFinite(val) || val < 0) return 'Informe o valor de hoje.';
      const x = { id: a ? a.id : uid(), name: v.name.slice(0, 40), cents: Math.round(val * 100), kind: v.kind === 'bem' ? 'bem' : 'invest' };
      S.extras.assets = S.extras.assets.filter(y => y.id !== x.id).concat([x]);
      await store.saveExtras(); return null;
    },
    onDelete: a ? async () => { S.extras.assets = S.extras.assets.filter(y => y.id !== a.id); await store.saveExtras(); } : null });
}
function netWorthSection() {
  const cur = curYm(); let contas = 0, metas = 0, cart = 0, inv = 0, div = 0;
  for (const w of allWallets()) {
    if (isSpend(w)) contas += balW(cur, w.id);
    else if (w.type === 'meta') metas += allBal(w);
    else if (w.type === 'cartao') cart += Math.max(0, -allBal(w));
  }
  for (const a of S.extras.assets) inv += a.cents;
  for (const d of S.extras.debts) div += d.bal;
  const total = contas + metas + inv - cart - div;
  const sec = h('section', { class: 'sec' }, h('h2', { text: 'Patrimônio' }),
    h('div', { class: 'nw-total' + (total < 0 ? ' neg' : ''), text: brl(total) }),
    h('p', { class: 'muted', text: 'Tudo o que você tem menos tudo o que deve, hoje.' }));
  const row = (label, v, onclick) => sec.append(h('div', { class: 'nw-row' },
    onclick ? h('button', { type: 'button', class: 'link-btn', 'aria-label': 'Editar ' + label, text: label, onclick }) : h('span', { text: label }),
    h('span', { text: v < 0 ? '− ' + brl(-v) : brl(v) })));
  row('Contas e dinheiro', contas);
  if (metas) row('Guardado em metas', metas);
  for (const a of S.extras.assets) row(a.name, a.cents, () => openAsset(a));
  if (cart) row('Faturas de cartão em aberto', -cart);
  if (div) row('Dívidas', -div);
  sec.append(h('div', {}, h('button', { type: 'button', class: 'btn sm ghost', text: 'Adicionar investimento ou bem', onclick: () => openAsset(null) })));
  return sec;
}

/* ---------- etiquetas: #viagem, #obra ---------- */
const tagsOf = t => (t.desc.match(/#[\p{L}\d_-]+/gu) || []).map(x => x.toLowerCase());
function tagsSection(ym) {
  const all = {}, month = {};
  for (const t of S.tx) {
    if (t.type !== 'out') continue;
    for (const g of tagsOf(t)) { all[g] = (all[g] || 0) + t.cents; if (t.date.slice(0, 7) === ym) month[g] = (month[g] || 0) + t.cents; }
  }
  const keys = Object.keys(all).sort((a, b) => all[b] - all[a]);
  const sec = h('section', { class: 'sec' }, h('h2', { text: 'Etiquetas' }));
  if (!keys.length) {
    sec.append(h('p', { class: 'muted', text: 'Para somar os gastos de uma viagem, obra ou projeto, escreva uma etiqueta com # no lançamento, por exemplo: "gastei 200 no hotel #praia".' }));
    return sec;
  }
  for (const g of keys.slice(0, 10)) sec.append(h('div', { class: 'item' },
    h('button', { type: 'button', class: 'item-main as-btn', 'aria-label': 'Ver lançamentos com ' + g, onclick: () => { S.q = g; $('#q').value = g; setView('extrato'); } },
      h('b', { text: g }), h('span', { class: 'sub', text: month[g] ? brl(month[g]) + ' em ' + mesNome(ym) : 'nada em ' + mesNome(ym) })),
    h('span', { class: 'amt', text: brl(all[g]) })));
  sec.append(h('p', { class: 'muted', text: 'Total de cada etiqueta desde o começo. Toque em uma para ver os lançamentos do mês.' }));
  return sec;
}

/* ---------- relatório mensal em PDF, montado aqui mesmo ---------- */
const PDF_W = { ' ': 278, ' ': 278, '−': 584,'.': 278, ',': 278, ':': 278, '/': 278, '-': 333, '(': 333, ')': 333, '+': 584, '$': 556, 'R': 722, '%': 889, '·': 278 };
const pdfNorm = s => String(s).replace(/[−–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/×/g, 'x');
function pdfWidth(s, size) {
  let w = 0;
  for (const ch of s) w += PDF_W[ch] || (ch >= '0' && ch <= '9' ? 556 : ch >= 'A' && ch <= 'Z' ? 680 : 520);
  return w * size / 1000;
}
function pdfEsc(s) {
  let o = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c === 40 || c === 41 || c === 92) o += '\\' + ch;
    else if (c >= 32 && c < 127) o += ch;
    else if (c >= 160 && c <= 255) o += '\\' + c.toString(8);
    else o += '?';
  }
  return o;
}
function pdfBuild(pages) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [' + pages.map((p, i) => (5 + i * 2) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'];
  pages.forEach((c, i) => {
    objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>');
    objs.push('<< /Length ' + c.length + ' >>\nstream\n' + c + '\nendstream');
  });
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((b, i) => { off.push(out.length); out += (i + 1) + ' 0 obj\n' + b + '\nendobj\n'; });
  const xref = out.length;
  return out + 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
}
function pdfReport(ym) {
  const pages = [], L = 48, R = 547, nome = mesNome(ym) + ' de ' + ym.slice(0, 4);
  let c = '', y = 0;
  const text = (x, yy, s, size, bold, align, gray) => {
    s = pdfNorm(s);
    const px = align === 'r' ? x - pdfWidth(s, size) : x;
    c += (gray ? '0.4 g ' : '0 g ') + 'BT /' + (bold ? 'F2' : 'F1') + ' ' + size + ' Tf ' + px.toFixed(1) + ' ' + yy.toFixed(1) + ' Td (' + pdfEsc(s) + ') Tj ET\n';
  };
  const rule = yy => { c += '0.8 G 0.5 w ' + L + ' ' + yy.toFixed(1) + ' m ' + R + ' ' + yy.toFixed(1) + ' l S\n'; };
  const bar = (x, yy, w, hh) => { c += '0.106 0.247 0.816 rg ' + x.toFixed(1) + ' ' + yy.toFixed(1) + ' ' + Math.max(1, w).toFixed(1) + ' ' + hh + ' re f\n'; };
  const open = () => { c = ''; y = 790; };
  const need = hgt => { if (y - hgt < 60) { pages.push(c); open(); text(L, y, 'Caderneta · relatório de ' + nome + ' (continuação)', 9, false, null, true); y -= 24; } };
  const head = s => { need(44); y -= 12; text(L, y, s, 12, true); y -= 6; rule(y); y -= 16; };
  const pair = (label, value, bold) => { need(16); text(L, y, label, 10, bold); text(R, y, value, 10, bold, 'r'); y -= 16; };
  const clip = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;

  open();
  text(L, y, 'Caderneta', 22, true); y -= 20;
  text(L, y, 'Relatório de ' + nome, 12);
  text(R, y, 'Gerado em ' + fmtDay(todayStr()) + '/' + todayStr().slice(0, 4), 9, false, 'r', true); y -= 12;
  const st = startOf(ym), tt = totals(ym), list = monthTx(ym), pend = pendingOf(ym);
  head('Resumo do mês');
  pair('Saldo inicial', brl(st.cents)); pair('Entradas', brl(tt.inn)); pair('Saídas', brl(tt.out));
  pair('Saldo', brl(st.cents + tt.inn - tt.out), true);
  if (pend) pair('Falta pagar (contas e faturas)', brl(pend));
  const by = catsOf(ym, 0), cats = Object.keys(by).sort((a, b) => by[b] - by[a]), total = sumOf(by);
  if (cats.length) {
    head('Gastos por categoria');
    for (const k of cats) {
      need(16); text(L, y, k, 10); bar(190, y - 1, by[k] / by[cats[0]] * 190, 7);
      text(470, y, Math.round(by[k] / total * 100) + '%', 9, false, 'r', true); text(R, y, brl(by[k]), 10, false, 'r'); y -= 16;
    }
    pair('Total de gastos', brl(total), true);
    const prev = addMonths(ym, -1), tb = sumOf(catsOf(prev, 0));
    if (tb) { need(16); text(L, y, 'Em ' + mesNome(prev) + ' o total foi ' + brl(tb) + ': ' + (total === tb ? 'igual.' : brl(Math.abs(total - tb)) + (total > tb ? ' a mais agora.' : ' a menos agora.')), 9, false, null, true); y -= 16; }
  }
  const bills = billsFor(ym);
  if (bills.length) {
    head('Contas e faturas');
    for (const b of bills) { need(16); text(L, y, clip(b.name, 40), 10); text(300, y, 'dia ' + Number(b.due.slice(8)) + ' · ' + dueStatus(b).text, 9, false, null, true); text(R, y, brl(b.paid ? b.cents : b.open), 10, false, 'r'); y -= 16; }
  }
  const lims = Object.keys(S.limits);
  if (lims.length) {
    head('Limites por categoria');
    for (const k of lims) { const li = limInfo(k, ym), v = by[k] || 0; need(16); text(L, y, k, 10); text(300, y, v > li.lim ? 'passou do limite' : 'dentro do limite', 9, false, null, true); text(R, y, brl(v) + ' de ' + brl(li.lim), 10, false, 'r'); y -= 16; }
  }
  if (list.length) {
    head('Lançamentos');
    for (const t of list.slice().reverse()) {
      need(14); text(L, y, fmtDay(t.date), 9, false, null, true); text(84, y, clip(t.desc, 42), 9);
      text(330, y, clip(t.type === 'tr' ? 'Transferência' : t.cat, 26), 9, false, null, true); text(R, y, signed(t), 9, false, 'r'); y -= 14;
    }
  }
  pages.push(c);
  return pdfBuild(pages.map((p, i) => { c = p; text(R, 36, 'Página ' + (i + 1) + ' de ' + pages.length, 8, false, 'r', true); return c; }));
}
async function savePdfReport(ym) {
  try { await saveFile('caderneta-relatorio-' + ym + '.pdf', pdfReport(ym), 'application/pdf'); toast('Relatório salvo'); }
  catch (e) {
    if (e && e.code === 'declined') return;
    toast(e && e.code === 'host_unavailable' ? 'Este aplicativo não salva arquivos. Abra a Caderneta no navegador.' : 'Não consegui salvar o relatório agora.');
  }
}

/* ---------- importar extrato do banco (OFX ou CSV) ---------- */
function bankAct(amt, date, memo) {
  memo = String(memo || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const type = amt < 0 ? 'out' : 'in', p = plain(memo);
  return { op: 'add', type, amount: Math.round(Math.abs(amt) * 100) / 100, date,
    desc: memo ? memo.charAt(0).toUpperCase() + memo.slice(1).toLowerCase() : (type === 'in' ? 'Recebimento' : 'Despesa'),
    cat: type === 'out' ? (catOrNull(memo) || 'Outros') : (/salario|folha de pag/.test(p) ? 'Salário' : 'Recebimentos'),
    pay: /\bpix\b/.test(p) ? 'pix' : /boleto/.test(p) ? 'boleto' : /debito/.test(p) ? 'débito' : '' };
}

/* CSV de banco: cada banco usa um separador, um formato de data e nomes de coluna diferentes */
function csvRows(txt, sep) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"' && !cur.trim()) { q = true; cur = ''; }
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
}
function csvSep(txt) {
  const lines = txt.split(/\r?\n/).filter(l => l.trim()).slice(0, 15);
  let best = ';', top = 0;
  for (const s of [';', '\t', ',', '|']) {
    const n = lines.map(l => l.split(s).length - 1).sort((a, b) => a - b)[Math.floor(lines.length / 2)] || 0;
    if (n > top) { top = n; best = s; }
  }
  return best;
}
function csvDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/), d = '';
  if (m) d = m[1] + '-' + m[2] + '-' + m[3];
  else if ((m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/))) d = (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})$/))) d = new Date().getFullYear() + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return d && validDate(d) ? d : '';
}
function csvMoney(s) {
  s = String(s || '').replace(/\s/g, '').replace(/R\$/i, '');
  if (!/\d/.test(s)) return NaN;
  const neg = /^\(.*\)$/.test(s) || /^[-−]/.test(s) || /[-−]$/.test(s) || /\dD$/i.test(s);
  s = s.replace(/[()+\-−]/g, '').replace(/[DC]$/i, '');
  if (!/^[\d.,]+$/.test(s)) return NaN;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lc >= 0) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  else if (ld >= 0) s = /\.\d{1,2}$/.test(s) ? s.slice(0, ld).replace(/\./g, '') + s.slice(ld) : s.replace(/\./g, '');
  const v = parseFloat(s);
  return isFinite(v) ? (neg ? -v : v) : NaN;
}
function parseCsvBank(txt) {
  if (txt.charCodeAt(0) === 0xFEFF) txt = txt.slice(1);
  const rows = csvRows(txt, csvSep(txt)), out = { acts: [], more: false, card: false };
  const HDR = /^(data|date|dt)\b|valor|amount|value|descri|histor|lancamento|title|titulo|detalhe|estabelec|credito|debito|entrada|saida|saldo/;
  let hi = -1;
  for (let i = 0; i < Math.min(rows.length, 40) && hi < 0; i++)
    if (rows[i].filter(c => HDR.test(plain(c))).length >= 2 && !rows[i].some(c => csvDate(c))) hi = i;
  let cDate = -1, cAmt = -1, cCr = -1, cDb = -1, cDc = -1; const cDesc = [];
  if (hi >= 0) rows[hi].forEach((c, i) => {
    const p = plain(c);
    if (/saldo|balance/.test(p)) return;
    if (/^(data|date|dt)\b/.test(p)) { if (cDate < 0) cDate = i; }
    else if (/deb.*cred|cred.*deb|^d\/c$|^tipo|natureza/.test(p)) { if (cDc < 0) cDc = i; }
    else if (/credito|entrada|^receita/.test(p)) { if (cCr < 0) cCr = i; }
    else if (/debito|saida|^despesa/.test(p)) { if (cDb < 0) cDb = i; }
    else if (/valor|amount|value|quantia|montante/.test(p)) { if (cAmt < 0) cAmt = i; }
    else if (/descri|histor|lancamento|title|titulo|detalhe|estabelec|memo|favorecido/.test(p)) cDesc.push(i);
  });
  const data = rows.slice(hi + 1);
  if (cDate < 0 || (cAmt < 0 && cCr < 0 && cDb < 0)) {
    /* sem cabeçalho reconhecido: descobre as colunas pelo conteúdo */
    const n = Math.max(0, ...data.map(r => r.length)), share = (i, f) => data.filter(r => f(r[i])).length / (data.length || 1);
    cDate = cAmt = cCr = cDb = cDc = -1; cDesc.length = 0;
    for (let i = 0; i < n && cDate < 0; i++) if (share(i, c => !!csvDate(c)) >= .7) cDate = i;
    for (let i = 0; i < n && cAmt < 0; i++) if (i !== cDate && share(i, c => isFinite(csvMoney(c))) >= .7) cAmt = i;
    let len = 0;
    for (let i = 0; i < n; i++) {
      if (i === cDate || i === cAmt || share(i, c => isFinite(csvMoney(c)) || !!csvDate(c)) > .5) continue;
      const avg = data.reduce((s, r) => s + String(r[i] || '').length, 0) / (data.length || 1);
      if (avg > len) { len = avg; cDesc[0] = i; }
    }
    if (cDate < 0 || cAmt < 0) return out;
  }
  const items = [];
  for (const r of data) {
    const date = csvDate(r[cDate]);
    if (!date) continue;
    let amt;
    if (cAmt >= 0) amt = csvMoney(r[cAmt]);
    else { const cr = csvMoney(r[cCr]), db = csvMoney(r[cDb]); amt = (isFinite(cr) ? Math.abs(cr) : 0) - (isFinite(db) ? Math.abs(db) : 0); }
    if (!isFinite(amt) || !amt) continue;
    let signed = cAmt < 0 || amt < 0;
    if (cDc >= 0) {
      const k = plain(r[cDc] || '');
      if (/^(d|deb\.?|debito|saida)(\s|$)/.test(k)) { amt = -Math.abs(amt); signed = true; }
      else if (/^(c|cred\.?|credito|entrada)(\s|$)/.test(k)) { amt = Math.abs(amt); signed = true; }
    }
    const memo = cDesc.map(i => r[i] || '').filter((v, i, a) => v && a.indexOf(v) === i).join(' ');
    if (/^saldo\b|saldo (anterior|do dia|final|total|disponivel|bloqueado)|^total\b/.test(plain(memo))) continue;
    items.push({ amt, date, memo, signed });
  }
  /* fatura de cartão costuma vir com as compras em valor positivo, sem sinal */
  const pos = items.filter(x => x.amt > 0);
  out.card = items.length >= 3 && !items.some(x => x.signed && x.amt > 0) && pos.length / items.length >= .8 &&
    !pos.some(x => /recebid|salario|deposito|rendiment|resgate|provento/.test(plain(x.memo)));
  /* na fatura, o pagamento dela mesma não é entrada de dinheiro */
  const keep = out.card ? items.filter(x => !(x.amt < 0 && /pagamento (recebido|de fatura|efetuado)/.test(plain(x.memo)))) : items;
  out.more = keep.length > 5000;
  out.acts = keep.slice(0, 5000).map(x => bankAct(out.card ? -x.amt : x.amt, x.date, x.memo));
  return out;
}
function parseOfx(txt) {
  const acts = [], tag = (b, n) => { const m = b.match(new RegExp('<' + n + '>([^<\\r\\n]*)', 'i')); return m ? m[1].trim() : ''; };
  for (const b of txt.split(/<STMTTRN>/i).slice(1, 5001)) {
    const amt = parseFloat(tag(b, 'TRNAMT').replace(',', '.')), dt = tag(b, 'DTPOSTED');
    const date = dt.slice(0, 4) + '-' + dt.slice(4, 6) + '-' + dt.slice(6, 8);
    if (!isFinite(amt) || !amt || !validDate(date)) continue;
    acts.push(bankAct(amt, date, tag(b, 'MEMO') || tag(b, 'NAME')));
  }
  return acts;
}
async function importExtrato(file) {
  if (!file) return;
  if (!canWrite()) return toast('Aguarde seus dados abrirem e tente de novo.');
  let txt = '', buf;
  try { buf = await file.arrayBuffer(); } catch (e) { return toast('Não consegui ler o arquivo.'); }
  const b = new Uint8Array(buf.slice(0, 4)), name = String(file.name || '');
  if ((b[0] === 0x50 && b[1] === 0x4B) || (b[0] === 0xD0 && b[1] === 0xCF) || /\.xlsx?$/i.test(name)) return toast('Esse arquivo é uma planilha do Excel. No banco, escolha exportar em CSV ou OFX.');
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return toast('Não consigo ler PDF por aqui. ' + (sample && !aiOff ? 'Mande o PDF pelo clipe, na Conversa.' : 'No banco, escolha exportar em CSV ou OFX.'));
  /* banco brasileiro ainda exporta muito em windows-1252: tenta UTF-8 e, se não for, usa o outro */
  try { txt = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { try { txt = new TextDecoder('windows-1252').decode(buf); } catch (e2) { return toast('Não consegui ler o arquivo.'); } }
  const ofx = /<STMTTRN>|<OFX>/i.test(txt), res = ofx ? { acts: parseOfx(txt), more: false, card: false } : parseCsvBank(txt), acts = res.acts;
  if (!acts.length) return toast(ofx ? 'Não achei movimentações nesse extrato OFX.' : 'Não achei movimentações. O arquivo precisa ser o extrato do banco em OFX ou CSV, com data e valor.');
  const um = { id: uid(), role: 'user', text: '', ts: Date.now(), att: [name || 'extrato'], thumbs: null };
  const bot = { id: uid(), role: 'bot', text: '', ts: Date.now(), rows: [], notes: [] };
  S.chat.push(um, bot);
  try {
    await applyResult({ reply: (acts.length === 1 ? 'Encontrei 1 movimentação no extrato.' : 'Encontrei ' + acts.length + ' movimentações no extrato.') +
      (res.more ? ' O arquivo tem mais; li as 5.000 primeiras. Para o resto, exporte um período menor.' : '') +
      (res.card ? ' Os valores vieram sem sinal, então tratei como fatura de cartão: compras como saída.' : '') +
      ' Desmarque pagamentos de fatura e transferências entre as suas contas para não contar duas vezes.', actions: acts }, bot, 'extrato');
  } catch (e) { bot.text = 'Não consegui ler o extrato. Tente de novo.'; }
  setView('conversa'); render(); renderChat(true); store.saveChat();
}
$('#file-ofx').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; importExtrato(f); });
