'use strict';
/* Gráficos de leitura, comparação com o mês anterior, projeção e sugestões de economia.
   Tudo é calculado a partir dos lançamentos, sem IA. Usa as funções de app.js. */

const brl0 = c => (c < 0 ? '-' : '') + 'R$ ' + Math.round(Math.abs(c) / 100).toLocaleString('pt-BR');
const avg = a => a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : 0;
const ESSENCIAIS = ['Moradia', 'Contas', 'Saúde', 'Educação', 'Dívidas', 'Impostos e taxas'];
/* despesas que vêm uma vez por mês: não entram no "gasto por dia" quando não há histórico */
const FIXAS = ['Moradia', 'Contas', 'Educação', 'Dívidas', 'Impostos e taxas', 'Assinaturas'];
const dayOf = t => Number(t.date.slice(8));

/* ---------- peças dos gráficos ---------- */
function group() { const f = document.createDocumentFragment(); for (const n of arguments) if (n) f.append(n); return f; }
function frame(W, H, T, base, label, aria) {
  const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', 'aria-label': aria });
  svg.append(sv('line', { x1: 2, x2: W - 2, y1: T, y2: T, stroke: 'var(--rule)' }));
  svg.append(sv('line', { x1: 2, x2: W - 2, y1: base, y2: base, stroke: 'var(--rule)' }));
  svg.append(sv('text', { x: 2, y: T - 6 }, label));
  return svg;
}
/* barra com a ponta arredondada e a base reta; para baixo quando o valor é negativo */
function barPath(x, y, w, hh, r, down) {
  r = Math.min(r, w / 2, hh);
  const f = v => v.toFixed(1), x2 = x + w, y2 = y + hh;
  return down
    ? 'M' + f(x) + ',' + f(y) + 'V' + f(y2 - r) + 'Q' + f(x) + ',' + f(y2) + ' ' + f(x + r) + ',' + f(y2) + 'H' + f(x2 - r) + 'Q' + f(x2) + ',' + f(y2) + ' ' + f(x2) + ',' + f(y2 - r) + 'V' + f(y) + 'Z'
    : 'M' + f(x) + ',' + f(y2) + 'V' + f(y + r) + 'Q' + f(x) + ',' + f(y) + ' ' + f(x + r) + ',' + f(y) + 'H' + f(x2 - r) + 'Q' + f(x2) + ',' + f(y) + ' ' + f(x2) + ',' + f(y + r) + 'V' + f(y2) + 'Z';
}
function hitArea(svg, x, w, T, hh, text, read, onShow) {
  const r = sv('rect', { x: x.toFixed(1), y: T, width: Math.max(1, w).toFixed(1), height: hh, fill: 'transparent' });
  const show = () => { read.textContent = text; if (onShow) onShow(); };
  r.addEventListener('pointerenter', show); r.addEventListener('click', show);
  svg.append(r);
}
function tableView(head, rows) {
  return h('details', { class: 'tbl' }, h('summary', { text: 'Ver em tabela' }),
    h('table', {},
      h('thead', {}, h('tr', {}, head.map(x => h('th', { scope: 'col', text: x })))),
      h('tbody', {}, rows.map(r => h('tr', {}, r.map((c, i) => i ? h('td', { text: c }) : h('th', { scope: 'row', text: c })))))));
}
function dayTicks(svg, n, x, H) {
  for (const d of [1, 5, 10, 15, 20, 25, n]) svg.append(sv('text', { x: x(d).toFixed(1), y: H - 5, 'text-anchor': d === 1 ? 'start' : d === n ? 'end' : 'middle' }, String(d)));
}

/* ---------- gasto por dia ---------- */
function dayChart(ym, outs) {
  const n = daysIn(ym), per = new Array(n).fill(0);
  for (const t of outs) per[dayOf(t) - 1] += t.cents;
  const max = Math.max.apply(null, per);
  if (!max) return null;
  const W = 320, H = 124, T = 22, B = 18, base = H - B, bw = (W - 4) / n;
  const svg = frame(W, H, T, base, brl0(max), 'Gasto por dia em ' + mesNome(ym) + '. Maior dia: ' + brl(max));
  const today = ym === curYm() ? new Date().getDate() : -1, total = per.reduce((s, v) => s + v, 0);
  const read = h('p', { class: 'chart-read', text: 'Média de ' + brl(Math.round(total / (today > 0 ? today : n))) + ' por dia. Toque em um dia para ver o valor.' });
  per.forEach((v, i) => {
    const x = 2 + i * bw;
    if (v) { const hh = Math.max(2, v / max * (base - T)); svg.append(sv('path', { d: barPath(x + 1, base - hh, bw - 2, hh, 3), fill: 'var(--vermelho)', opacity: i + 1 === today ? 1 : .6 })); }
    hitArea(svg, x, bw, T, base - T, 'Dia ' + (i + 1) + ': ' + brl(v), read);
  });
  dayTicks(svg, n, d => 2 + (d - .5) * bw, H);
  return group(svg, read);
}

/* ---------- saldo dia a dia, com previsão até o fim do mês ---------- */
function balanceSeries(ym) {
  const n = daysIn(ym), A = spendSet(), per = new Array(n + 1).fill(0), cur = curYm();
  for (const t of monthTx(ym)) per[dayOf(t)] += deltaA(t, A);
  const today = ym === cur ? new Date().getDate() : ym < cur ? n : 0;
  const pts = []; let b = startOf(ym).cents;
  for (let d = 1; d <= today; d++) { b += per[d]; pts.push({ d, v: b }); }
  if (ym !== cur || today >= n) return { n, today, pts, proj: null, perDay: 0, end: b };
  const rest = expectedRest(ym, today), perDay = Math.round(rest.total / (n - today)), due = new Array(n + 1).fill(0);
  for (const it of billsFor(ym)) if (!it.paid) due[Math.min(n, Math.max(today + 1, Number(it.due.slice(8))))] += it.open;
  const proj = []; let pb = b;
  for (let d = today + 1; d <= n; d++) { pb += per[d] - perDay - due[d]; proj.push({ d, v: pb }); }
  return { n, today, pts, proj, perDay, rest, end: pb };
}
/* quanto ainda deve sair até o fim do mês: o que você costuma gastar do mesmo dia em diante
   (média dos últimos meses) ou, sem histórico, o ritmo do dia a dia deste mês */
function expectedRest(ym, today) {
  const A = spendSet(), n = daysIn(ym), hist = histMonths(ym, 3);
  const free = t => t.type === 'out' && A.has(txW(t)) && !t.bill;
  if (hist.length) {
    const total = avg(hist.map(m => { let s = 0; for (const t of monthTx(m)) if (free(t) && dayOf(t) > today) s += t.cents; return s; }));
    return { total, hist: hist.length };
  }
  let cash = 0;
  for (const t of monthTx(ym)) if (free(t) && dayOf(t) <= today && FIXAS.indexOf(t.cat) < 0) cash += t.cents;
  return { total: Math.round(cash / today) * (n - today), hist: 0 };
}
function balanceChart(ym) {
  if (!monthTx(ym).length) return null;
  const sr = balanceSeries(ym);
  if (!sr.pts.length) return null;
  const all = sr.pts.concat(sr.proj || []), vals = all.map(p => p.v);
  let max = Math.max.apply(null, vals.concat([0])), min = Math.min.apply(null, vals.concat([0]));
  if (max === min) max = min + 100;
  const W = 320, H = 156, L = 6, R = 8, T = 24, B = 18, pw = W - L - R, ph = H - T - B;
  const x = d => L + (sr.n === 1 ? 0 : (d - 1) / (sr.n - 1) * pw), y = v => T + (max - v) / (max - min) * ph;
  const last = sr.pts[sr.pts.length - 1], end = all[all.length - 1], low = all.reduce((m, p) => p.v < m.v ? p : m, all[0]);
  const neg = all.find(p => p.v < 0);
  const svg = frame(W, H, T, y(0), brl0(max), 'Saldo dia a dia em ' + mesNome(ym) + '. ' + (sr.proj ? 'Hoje ' + brl(last.v) + ', previsão de ' + brl(end.v) + ' no dia ' + sr.n + '.' : 'Terminou em ' + brl(end.v) + '.'));
  if (min < 0) svg.append(sv('line', { x1: 2, x2: W - 2, y1: H - B, y2: H - B, stroke: 'var(--rule)' }));
  const line = pts => pts.map((p, i) => (i ? 'L' : 'M') + x(p.d).toFixed(1) + ',' + y(p.v).toFixed(1)).join('');
  svg.append(sv('path', { d: line(all) + 'L' + x(end.d).toFixed(1) + ',' + y(0).toFixed(1) + 'L' + x(all[0].d).toFixed(1) + ',' + y(0).toFixed(1) + 'Z', fill: 'var(--azul)', opacity: .1 }));
  svg.append(sv('path', { d: line(sr.pts), fill: 'none', stroke: 'var(--azul)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  if (sr.proj) svg.append(sv('path', { d: line([last].concat(sr.proj)), fill: 'none', stroke: 'var(--azul)', 'stroke-width': 2, 'stroke-dasharray': '2 5', 'stroke-linecap': 'round' }));
  const cross = sv('line', { x1: 0, x2: 0, y1: T, y2: H - B, stroke: 'var(--muted)', 'stroke-width': 1, visibility: 'hidden' });
  svg.append(cross);
  const dot = p => svg.append(sv('circle', { cx: x(p.d).toFixed(1), cy: y(p.v).toFixed(1), r: 4, fill: 'var(--azul)', stroke: 'var(--surface)', 'stroke-width': 2 }));
  dot(last); if (sr.proj) dot(end);
  const ly = y(end.v) - 9 < T + 12 ? y(end.v) + 17 : y(end.v) - 9;
  svg.append(sv('text', { x: W - R, y: ly.toFixed(1), 'text-anchor': 'end', class: 'strong' }, brl0(end.v)));
  dayTicks(svg, sr.n, x, H);
  let dflt = sr.proj ? 'Hoje: ' + brl(last.v) + '. Previsão para o dia ' + sr.n + ': ' + brl(end.v) + '.' : 'Terminou em ' + brl(end.v) + '. Menor saldo: ' + brl(low.v) + ', no dia ' + low.d + '.';
  if (sr.proj && neg) dflt += neg.d <= sr.today ? ' O saldo ficou negativo no dia ' + neg.d + '.' : ' Nesse ritmo, o saldo fica negativo a partir do dia ' + neg.d + '.';
  const read = h('p', { class: 'chart-read', text: dflt });
  const step = sr.n > 1 ? pw / (sr.n - 1) : pw;
  for (const p of all) hitArea(svg, x(p.d) - step / 2, step, T, ph, 'Dia ' + p.d + ': ' + brl(p.v) + (p.d > sr.today ? ' (previsão)' : ''), read, () => {
    cross.setAttribute('x1', x(p.d).toFixed(1)); cross.setAttribute('x2', x(p.d).toFixed(1)); cross.setAttribute('visibility', 'visible');
  });
  svg.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); read.textContent = dflt; });
  const legend = sr.proj ? h('div', { class: 'legend' }, h('span', { class: 'lg line', text: 'Saldo até hoje' }), h('span', { class: 'lg line dash', text: 'Previsão' })) : null;
  const note = sr.proj ? h('p', { class: 'muted', text: (sr.rest.hist
    ? 'A previsão considera ' + brl(sr.rest.total) + ' de gastos até o dia ' + sr.n + ': é o que você costuma gastar do dia ' + (sr.today + 1) + ' em diante (média ' + (sr.rest.hist === 1 ? 'do último mês' : 'dos últimos ' + sr.rest.hist + ' meses') + ')'
    : 'A previsão mantém o seu gasto do dia a dia, ' + brl(sr.perDay) + ' por dia, sem repetir aluguel, contas e outras despesas que só vêm uma vez por mês')
    + (pendingOf(ym) ? ' e desconta as contas a pagar no dia do vencimento' : '') + '. Entradas que ainda vão chegar não entram na conta.' }) : null;
  return group(svg, legend, read, note, tableView(['Dia', 'Saldo'], all.map(p => [p.d + (p.d > sr.today ? ' (previsão)' : ''), brl(p.v)])));
}

/* ---------- últimos 6 meses ---------- */
function monthsChart(ym) {
  const data = [];
  for (let k = -5; k <= 0; k++) {
    const m = addMonths(ym, k); let spend = 0;
    for (const t of monthTx(m)) if (t.type === 'out') spend += t.cents;
    data.push({ m, inn: totals(m).inn, spend });
  }
  if (data.filter(d => d.inn || d.spend).length < 2) return null;
  const max = Math.max.apply(null, data.map(d => Math.max(d.inn, d.spend)));
  const W = 320, H = 134, T = 22, B = 18, gw = (W - 4) / 6, base = H - B, bw = Math.min(24, gw * .32);
  const svg = frame(W, H, T, base, brl0(max), 'Entradas e gastos dos últimos 6 meses: ' + data.map(d => mesNome(d.m) + ' entrou ' + brl(d.inn) + ' e gastou ' + brl(d.spend)).join('; '));
  const read = h('p', { class: 'chart-read', text: 'Toque em um mês para ver os valores.' });
  data.forEach((d, i) => {
    const cx = 2 + gw * (i + .5);
    const bar = (v, bx, fill) => { if (!v) return; const hh = Math.max(2, v / max * (base - T)); svg.append(sv('path', { d: barPath(bx, base - hh, bw, hh, 4), fill, opacity: d.m === ym ? 1 : .6 })); };
    bar(d.inn, cx - bw - 1, 'var(--azul)'); bar(d.spend, cx + 1, 'var(--vermelho)');
    svg.append(sv('text', { x: cx.toFixed(1), y: H - 5, 'text-anchor': 'middle' }, mesCurto(d.m)));
    const diff = d.inn - d.spend;
    hitArea(svg, 2 + gw * i, gw, T, base - T, mesNome(d.m) + ': entrou ' + brl(d.inn) + ', gastou ' + brl(d.spend) + (diff >= 0 ? ', sobrou ' + brl(diff) : ', faltou ' + brl(-diff)), read);
  });
  return group(svg,
    h('div', { class: 'legend' }, h('span', { class: 'lg in', text: 'Entradas' }), h('span', { class: 'lg out', text: 'Gastos' })),
    read, tableView(['Mês', 'Entradas', 'Gastos', 'Diferença'], data.map(d => [mesNome(d.m), brl(d.inn), brl(d.spend), brl(d.inn - d.spend)])));
}

/* ---------- comparação com o mês anterior ---------- */
function catsOf(ym, upto) {
  const by = {};
  for (const t of monthTx(ym)) if (t.type === 'out' && (!upto || dayOf(t) <= upto)) by[t.cat] = (by[t.cat] || 0) + t.cents;
  return by;
}
const sumOf = o => Object.keys(o).reduce((s, k) => s + o[k], 0);
function compareSection(ym) {
  const prev = addMonths(ym, -1), cur = curYm();
  const sec = h('section', { class: 'sec' }, h('h2', { text: 'Comparado com ' + mesNome(prev) }));
  if (!monthTx(prev).some(t => t.type === 'out')) {
    sec.append(h('p', { class: 'muted', text: 'A comparação aparece quando houver gastos anotados em ' + mesNome(prev) + '.' }));
    return sec;
  }
  const upto = ym === cur ? new Date().getDate() : 0, uptoPrev = upto ? Math.min(upto, daysIn(prev)) : 0;
  const a = catsOf(ym, upto), b = catsOf(prev, uptoPrev), ta = sumOf(a), tb = sumOf(b), diff = ta - tb;
  const when = upto ? ' até o dia ' + upto : '';
  sec.append(h('p', { class: 'pace' }, h('span', {},
    'Você gastou ', h('strong', { text: brl(ta) }), ' em ' + mesNome(ym) + when + '. Em ' + mesNome(prev) + (upto ? ', até o mesmo dia' : '') + ', foram ', h('strong', { text: brl(tb) }),
    diff === 0 ? '.' : ': ' + brl(Math.abs(diff)) + (diff > 0 ? ' a mais' : ' a menos') + (tb ? ' (' + Math.round(Math.abs(diff) / tb * 100) + '%)' : '') + '.')));
  sec.append(h('div', { class: 'legend' }, h('span', { class: 'lg out', text: mesNome(ym) }), h('span', { class: 'lg before', text: mesNome(prev) })));
  const cats = Array.from(new Set(Object.keys(a).concat(Object.keys(b)))).sort((p, q) => Math.max(a[q] || 0, b[q] || 0) - Math.max(a[p] || 0, b[p] || 0)).slice(0, 7);
  const max = Math.max.apply(null, cats.map(c => Math.max(a[c] || 0, b[c] || 0))) || 1;
  const row = (v, cls) => { const i = h('i', { class: cls }); i.style.width = Math.max(1, v / max * 100) + '%'; return h('div', { class: 'cmp-bar' }, h('span', { class: 'cmp-track' }, v ? i : null), h('span', { text: brl(v) })); };
  for (const c of cats) {
    const va = a[c] || 0, vb = b[c] || 0, d = va - vb;
    sec.append(h('div', { class: 'cat' },
      h('div', { class: 'cat-top' }, h('b', { text: c }), h('span', { text: d === 0 ? 'igual' : brl(Math.abs(d)) + (d > 0 ? ' a mais' : ' a menos') })),
      row(va, 'now'), row(vb, 'before')));
  }
  return sec;
}

/* ---------- projeção dos próximos meses ---------- */
function histMonths(ym, n) { const out = []; for (let k = 1; k <= n; k++) { const m = addMonths(ym, -k); if (monthTx(m).length) out.push(m); } return out; }
function forecast(n) {
  const cur = curYm(), A = spendSet(), hist = histMonths(cur, 3);
  const inc = m => { let s = 0; for (const t of monthTx(m)) if (t.type === 'in' && A.has(txW(t))) s += t.cents; return s; };
  const vari = m => { let s = 0; for (const t of monthTx(m)) if (t.type === 'out' && A.has(txW(t)) && !t.bill) s += t.cents; return s; };
  const sr = balanceSeries(cur);
  let fixNow = 0;
  for (const t of monthTx(cur)) if (t.type === 'out' && A.has(txW(t)) && !t.bill && FIXAS.indexOf(t.cat) >= 0) fixNow += t.cents;
  const income = hist.length ? avg(hist.map(inc)) : inc(cur), variable = hist.length ? avg(hist.map(vari)) : sr.perDay * 30 + fixNow;
  const rows = []; let bal = sr.end;
  for (let k = 1; k <= n; k++) {
    const m = addMonths(cur, k); let fixed = 0, known = 0;
    for (const it of billsFor(m)) if (!it.paid) fixed += it.open;
    for (const t of monthTx(m)) known += deltaA(t, A);
    bal += income + known - fixed - variable;
    rows.push({ m, income: income + Math.max(0, known), out: fixed + variable + Math.max(0, -known), fixed, end: bal });
  }
  return { rows, income, variable, hist, start: sr.end };
}
function forecastSection() {
  const cur = curYm(), sec = h('section', { class: 'sec' }, h('h2', { text: 'Projeção dos próximos meses' }));
  if (!S.tx.length) { sec.append(h('p', { class: 'muted', text: 'A projeção aparece depois dos primeiros lançamentos.' })); return sec; }
  const f = forecast(3), cols = [{ m: cur, end: f.start }].concat(f.rows);
  const vals = cols.map(c => c.end), max = Math.max.apply(null, vals.concat([0])), min = Math.min.apply(null, vals.concat([0]));
  const W = 320, H = 150, T = 26, B = 34, ph = H - T - B, gw = (W - 4) / cols.length, bw = 24;
  const y = v => T + (max - v) / ((max - min) || 1) * ph, zero = y(0);
  const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart', role: 'img', 'aria-label': 'Saldo previsto no fim de cada mês: ' + cols.map(c => mesNome(c.m) + ' ' + brl(c.end)).join('; ') });
  svg.append(sv('line', { x1: 2, x2: W - 2, y1: zero, y2: zero, stroke: 'var(--rule)' }));
  cols.forEach((c, i) => {
    const cx = 2 + gw * (i + .5), hh = Math.max(2, Math.abs(y(c.end) - zero)), down = c.end < 0;
    svg.append(sv('path', { d: barPath(cx - bw / 2, down ? zero : zero - hh, bw, hh, 4, down), fill: down ? 'var(--vermelho)' : 'var(--azul)', opacity: i ? .6 : 1 }));
    svg.append(sv('text', { x: cx.toFixed(1), y: (down ? zero + hh + 13 : zero - hh - 6).toFixed(1), 'text-anchor': 'middle', class: 'strong' }, brl0(c.end)));
    svg.append(sv('text', { x: cx.toFixed(1), y: H - 5, 'text-anchor': 'middle' }, mesCurto(c.m)));
  });
  sec.append(h('p', { class: 'muted', text: 'Saldo previsto no fim de cada mês, se nada mudar.' }), svg);
  sec.append(h('table', { class: 'fc' },
    h('thead', {}, h('tr', {}, ['Mês', 'Entra', 'Sai', 'Saldo final'].map(x => h('th', { scope: 'col', text: x })))),
    h('tbody', {}, f.rows.map(r => h('tr', {}, h('th', { scope: 'row', text: mesNome(r.m) }), h('td', { text: brl0(r.income) }), h('td', { text: brl0(r.out) }), h('td', { class: r.end < 0 ? 'amt out' : 'amt', text: brl0(r.end) }))))));
  const firstNeg = f.rows.find(r => r.end < 0);
  if (firstNeg) sec.append(h('p', { class: 'sub over', text: 'Nesse ritmo o saldo fica negativo em ' + mesNome(firstNeg.m) + '.' }));
  const fixed = f.rows[0].fixed;
  sec.append(h('p', { class: 'muted', text: 'Como é calculado: entradas de ' + brl(f.income) + ' por mês e ' + brl(f.variable) + ' de gastos do dia a dia (' +
    (f.hist.length ? 'média ' + (f.hist.length === 1 ? 'do último mês' : 'dos últimos ' + f.hist.length + ' meses') : 'com base neste mês, o único com lançamentos') + '), mais ' +
    (fixed ? brl(fixed) + ' em contas fixas e faturas já lançadas para ' + mesNome(f.rows[0].m) : 'as contas fixas e faturas que você cadastrar') +
    '. Não inclui compras novas no cartão nem valores guardados em metas. É uma estimativa, não uma garantia.' }));
  return sec;
}

/* ---------- onde dá para economizar ---------- */
function savingTips() {
  const cur = curYm(), t = todayStr(), day = new Date().getDate(), n = daysIn(cur), hist = histMonths(cur, 3);
  const outs = S.tx.filter(x => x.type === 'out' && x.date <= t);
  const tips = [];
  if (outs.length < 6) return tips;
  const curBy = catsOf(cur, day), curTotal = sumOf(curBy);
  const histBy = hist.map(m => catsOf(m, 0));

  for (const c of Object.keys(S.limits)) {
    const v = curBy[c] || 0, lim = S.limits[c];
    if (v > lim) tips.push({ w: v - lim, title: c + ' passou do limite', text: 'Você definiu ' + brl(lim) + ' e já gastou ' + brl(v) + '. Segurar os gastos nessa categoria até o fim do mês evita aumentar os ' + brl(v - lim) + ' de excesso.' });
  }
  const quais = hist.length === 1 ? 'no último mês' : 'nos últimos ' + hist.length + ' meses';
  if (hist.length && day >= 5) {
    for (const c of Object.keys(curBy)) {
      const media = avg(hist.map(m => catsOf(m, Math.min(day, daysIn(m)))[c] || 0)), extra = curBy[c] - media;
      if (media > 0 && curBy[c] > media * 1.2 && extra >= 3000 && !(S.limits[c] && curBy[c] > S.limits[c]))
        tips.push({ w: extra, title: c + ' está acima do seu normal', text: 'Até o dia ' + day + ' você gastou ' + brl(curBy[c]) + ' em ' + c + '. ' + quais.charAt(0).toUpperCase() + quais.slice(1) + ', até o mesmo dia, a média foi ' + brl(media) + ': ' + brl(extra) + ' a mais agora.' });
    }
  }
  const d30 = new Date(); d30.setDate(d30.getDate() - 30); const from = ymd(d30);
  const recent = outs.filter(x => x.date >= from && !x.bill && !x.pn);
  const subs = recent.filter(x => x.cat === 'Assinaturas'), subTotal = subs.reduce((s, x) => s + x.cents, 0);
  if (subTotal > 0) {
    const names = Array.from(new Set(subs.map(x => x.desc))).slice(0, 4).join(', ');
    tips.push({ w: Math.round(subTotal / 3), title: 'Assinaturas: ' + brl(subTotal) + ' por mês', text: 'Em um ano isso dá ' + brl(subTotal * 12) + ' (' + names + '). Vale conferir se você usa todas; cancelar uma já aparece no saldo todo mês.' });
  }
  const groups = {};
  for (const x of recent) {
    if (ESSENCIAIS.indexOf(x.cat) >= 0 || x.cat === 'Assinaturas') continue;
    const k = plain(x.desc).replace(/\s*\(\d+\/\d+\)$/, '');
    const g = groups[k] || (groups[k] = { name: x.desc, n: 0, sum: 0 });
    g.n++; g.sum += x.cents;
  }
  Object.keys(groups).map(k => groups[k]).filter(g => g.n >= 4).sort((p, q) => q.sum - p.sum).slice(0, 2).forEach(g => {
    tips.push({ w: Math.round(g.sum / 4), title: g.name + ': ' + g.n + ' vezes em 30 dias', text: 'Somou ' + brl(g.sum) + ', em média ' + brl(Math.round(g.sum / g.n)) + ' por vez. Cortar uma em cada quatro economiza cerca de ' + brl(Math.round(g.sum / 4)) + ' por mês.' });
  });
  const livres = Object.keys(curBy).filter(c => ESSENCIAIS.indexOf(c) < 0).sort((p, q) => curBy[q] - curBy[p]);
  if (livres.length && curTotal > 0 && curBy[livres[0]] / curTotal >= .3 && !tips.some(x => x.title.indexOf(livres[0]) === 0)) {
    const c = livres[0], mes = Math.max(curBy[c], avg(histBy.map(b => b[c] || 0)));
    tips.push({ w: Math.round(mes * .1), title: c + ' é ' + Math.round(curBy[c] / curTotal * 100) + '% dos seus gastos', text: 'É a categoria que mais pesa em ' + mesNome(cur) + ', fora as despesas essenciais: ' + brl(curBy[c]) + ' até agora. Reduzir 10% ali economiza cerca de ' + brl(Math.round(mes * .1)) + ' por mês.' });
  }
  let parc = 0, parcNext = 0; const next = addMonths(cur, 1);
  for (const x of S.tx) if (x.type === 'out' && x.pn && x.date > t) { parc += x.cents; if (x.date.slice(0, 7) === next) parcNext += x.cents; }
  if (parc > 0) tips.push({ w: parcNext, title: brl(parc) + ' já comprometidos em parcelas', text: (parcNext ? brl(parcNext) + ' caem em ' + mesNome(next) + '. ' : '') + 'Evitar novas compras parceladas até essas terminarem libera esse valor nos próximos meses.' });
  if (hist.length) {
    const A = spendSet();
    const inc = avg(hist.map(m => { let s = 0; for (const x of monthTx(m)) if (x.type === 'in' && A.has(txW(x))) s += x.cents; return s; }));
    const sp = avg(hist.map(m => sumOf(catsOf(m, 0))));
    if (inc > 0 && sp > inc) tips.push({ w: sp - inc, title: 'Você gastou mais do que recebeu', text: 'Na média ' + (hist.length === 1 ? 'do último mês' : 'dos últimos ' + hist.length + ' meses') + ', saíram ' + brl(sp) + ' e entraram ' + brl(inc) + '. Para equilibrar, é preciso cortar ' + brl(sp - inc) + ' por mês.' });
  }
  return tips.sort((p, q) => q.w - p.w).slice(0, 6);
}
function tipsSection() {
  const sec = h('section', { class: 'sec' }, h('h2', { text: 'Onde dá para economizar' })), tips = savingTips();
  if (!tips.length) { sec.append(h('p', { class: 'muted', text: 'Com mais alguns lançamentos eu consigo apontar onde o dinheiro está escapando. As sugestões melhoram a cada mês de histórico.' })); return sec; }
  sec.append(h('ul', { class: 'tips' }, tips.map(x => h('li', {}, h('b', { text: x.title }), h('span', { text: x.text })))));
  sec.append(h('p', { class: 'muted', text: 'Sugestões calculadas a partir do seu histórico de lançamentos. Os valores são aproximados.' }));
  return sec;
}
