'use strict';
/* Entende frases e perguntas sem IA. É o que a versão independente usa no dia a dia,
   e a reserva da versão com IA quando ela não está liberada. Usa as funções de app.js. */

/* Palavras que definem a categoria. Testadas em ordem, no texto sem acentos: a primeira que casar vale. */
const KW = [
  ['Assinaturas', /netflix|spotify|assinatura|amazon prime|prime video|disney|youtube premium|icloud|google one|\bhbo\b|globoplay|deezer|apple music|chatgpt|paramount|crunchyroll/],
  ['Compras', /mercado livre|shopee|amazon|shein|magalu|aliexpress|\btemu\b|\b(comprei|compramos) (um |uma |o |a )?(novo |nova )?(celular|iphone|notebook|computador|tablet|televis|tv\b|geladeira|fogao|maquina|microondas)/],
  ['Pets', /\bpets?\b|petshop|pet shop|racao|veterinari|banho e tosa|cachorro(?! quente)/],
  ['Viagem', /passagem aerea|passagens aereas|\bvoo\b|aviao|hotel|pousada|hospedagem|airbnb|booking|viagem|viajar/],
  ['Saúde', /posto de saude|farmacia|drogaria|remedio|medic[oa]|dentista|exame|consulta|plano de saude|convenio|academia|psicolog|terapia|fisioterapia|hospital|vacina|oculos/],
  ['Carro', /abasteci|abastecer|abastecimento|gasolina|combustivel|etanol|alcool|diesel|\bgnv\b|posto|estacionamento|estacionei|pedagio|sem parar|lava ?jato|lavagem|mecanico|oficina|troca de oleo|\boleo\b|pneu|borracharia|ipva|licenciamento|multa de transito|seguro auto|revisao|funilaria|\bcarro\b|\bmoto\b|\bveiculo\b/],
  ['Transporte', /uber|(?:^|\s)(?:um|uma|n[ao]|d[ao]|de|pel[ao])\s+99(?![.,\d])|\b99 ?(pop|taxi|app)\b|taxi|onibus|\bmetro\b|\btrem\b|passagem|bilhete unico|\bbrt\b|mototaxi|carona/],
  ['Moradia', /aluguel|condominio|iptu|reforma|faxina|diarista|moveis|\bsofa\b|colchao|material de construcao|pedreiro|encanador|eletricista|chaveiro|mudanca|prestacao da casa|financiamento da casa/],
  ['Mercado', /mercado|supermercado|feira|acougue|padaria|hortifruti|atacad|sacolao|mercearia|\bpao\b|leite|carne|frutas?\b|verduras?\b|assai|carrefour/],
  ['Alimentação', /almoco|almocei|jantar|jantei|\bjanta\b|lanche|lanchei|restaurante|ifood|pizza|hamburguer|\bcafe\b|\bbar\b|delivery|marmita|sorvete|acai|churrasco|cerveja|pastel|salgado|comida|rodizio|sushi|lanchonete|cachorro quente|hot dog|coxinha|refrigerante|agua de coco|\bbolo\b/],
  ['Contas', /\bluz\b|energia|\bagua\b|internet|celular|telefone|\bgas\b|wi-?fi|recarga|tv a cabo/],
  ['Educação', /curso|faculdade|escola|livro|mensalidade|material escolar|apostila|\baula\b|matricula|colegio|pos-?graduacao|ingles/],
  ['Filhos', /fralda|creche|mesada|brinquedo|\bbaba\b|pediatra|\bfilh[oa]s?\b/],
  ['Beleza', /salao|cabeleireir|barbeiro|barbearia|corte de cabelo|cortei o cabelo|manicure|\bunhas?\b|sobrancelha|maquiagem|perfume|cosmetic|depilacao|estetica|shampoo/],
  ['Roupas', /roupa|sapato|tenis|camisa|camiseta|\bcalca\b|vestido|bermuda|blusa|jaqueta|sandalia|chinelo|\bbolsa\b|\bbone\b/],
  ['Presentes e doações', /presente|doacao|doei|dizimo|vaquinha|\brifa\b|lembrancinha/],
  ['Dívidas', /emprestimo|financiamento|consorcio|divida|cheque especial/],
  ['Impostos e taxas', /imposto|\birpf?\b|simples nacional|\bdarf\b|\bmei\b|tarifa|anuidade|\btaxas?\b|\biof\b|juros|multa|cartorio/],
  ['Lazer', /cinema|\bshow\b|passeio|festa|\bjogos?\b|balada|ingresso|praia|parque|teatro/],
  ['Compras', /shopping|\bloja\b|eletronico|eletrodomestico|geladeira|\btv\b|televis|notebook|\bfone\b|panela|ferramenta/]
];
/* nomes mais claros quando a frase só tem o verbo: "abasteci 50" vira "Combustível" */
const DESC_FIX = { abasteci: 'Combustível', abastecimento: 'Combustível', almocei: 'Almoço', jantei: 'Jantar', lanchei: 'Lanche', estacionei: 'Estacionamento', ipva: 'IPVA', iptu: 'IPTU', transporte: '99' };
const NUM_W = { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60,
  setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700,
  oitocentos: 800, novecentos: 900 };
const WD = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const STOP = new Set(('pedi pedimos peguei pegamos gastei gastamos paguei pagamos comprei compramos recebi recebemos ganhei entrou entraram caiu saiu custou torrei dei mandei passei transferi pago ' +
  'reais real conto contos pila pilas hoje ontem anteontem pix debito credito dinheiro boleto cartao de do da dos das no na nos nas em com um uma uns umas o a os as e ' +
  'por pra para pro ao aos que foi deu la ai ali tambem mais depois agora ja so eu me meu minha x vezes parcelas parcelado parcelada parcelei vista dia r$ ' +
  'domingo segunda terca quarta quinta sexta sabado segunda-feira terca-feira quarta-feira quinta-feira sexta-feira passada passado ultimo ultima esse essa este esta').split(/\s+/));
const VERB_IN = /\b(recebi|recebemos|ganhei|entrou|entraram|salario|caiu|depositaram|vendi|reembolso|me pagou|me pagaram|me passou|me mandou|me devolveu|pix de|recebimento)\b/;
const VERB_OUT = /\b(pedi|pedimos|peguei|pegamos|gastei|gastamos|paguei|pagamos|comprei|compramos|pago|saiu|custou|torrei|dei|mandei|passei|transferi|pix para|pix pra|pix pro|almocei|jantei|abasteci)\b/;
const AMT_RE = /\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?/g;
const AJUDA = 'Não entendi. Tente assim: "gastei 45,90 no mercado no pix", "recebi 1.200 ontem", "paguei a luz", "guardei 200 para a viagem" ou "quanto gastei esta semana?".';

/* "quarenta e cinco e noventa" vira "45,90"; "dois mil e quinhentos" vira "2500" */
function spokenNumbers(text) {
  const tk = text.split(/\s+/).filter(Boolean), out = [];
  const key = w => plain(w).replace(/[^a-z]/g, '');
  const val = w => { const k = key(w); return k === 'mil' ? 'mil' : (Object.prototype.hasOwnProperty.call(NUM_W, k) ? NUM_W[k] : null); };
  const fits = (cur, x) => x >= 100 ? cur === 0 : x >= 10 ? cur % 100 === 0 : (cur % 10 === 0 && (cur % 100 === 0 || cur % 100 >= 20));
  const run = from => {
    let total = 0, cur = 0, j = from, n = 0, tail = '';
    while (j < tk.length) {
      let x = val(tk[j]), step = 1;
      if (x == null && n > 0 && plain(tk[j]) === 'e' && j + 1 < tk.length) { x = val(tk[j + 1]); step = 2; if (x == null) break; }
      if (x == null) break;
      if (x === 'mil') { total += (cur || 1) * 1000; cur = 0; }
      else if (fits(cur, x)) cur += x;
      else break;
      j += step; n++;
      tail = (tk[j - 1].match(/[.,;:!?]+$/) || [''])[0];
      if (tail) break;
    }
    return { v: total + cur, j, n, tail };
  };
  let i = 0;
  while (i < tk.length) {
    if (val(tk[i]) == null) { out.push(tk[i]); i++; continue; }
    /* "2 mil": o número já veio em algarismos, preNorm faz a conta */
    if (key(tk[i]) === 'mil' && out.length && /^\d+(?:[.,]\d+)?$/.test(out[out.length - 1])) { out.push(tk[i]); i++; continue; }
    const a = run(i);
    if (!a.n) { out.push(tk[i]); i++; continue; }
    const next = a.j < tk.length ? plain(tk[a.j]) : '';
    if (a.n === 1 && a.v === 1 && !/^(real|reais|conto|contos)/.test(next)) { out.push(tk[i]); i++; continue; }
    if (!a.tail && next === 'e' && a.j + 1 < tk.length && val(tk[a.j + 1]) != null && val(tk[a.j + 1]) !== 'mil') {
      const b = run(a.j + 1);
      if (b.n && b.v < 100) { out.push(a.v + ',' + pad(b.v) + b.tail); i = b.j; continue; }
    }
    out.push(a.v + a.tail); i = a.j;
  }
  return out.join(' ');
}
function preNorm(text) {
  let s = spokenNumbers(text);
  s = s.replace(/(\d+(?:[.,]\d+)?)\s*mil\b(?:\s+e\s+(\d{1,3})\b)?/gi, (m, a, b) => String(Math.round(parseBRL(a) * 1000 + (b ? Number(b) : 0))));
  s = s.replace(/(\d+)\s*(?:reais|real)?\s+e\s+(\d{1,2})\s*centavos?/gi, (m, a, b) => a + ',' + pad(Number(b)));
  s = s.replace(/(^|\s)(\d{1,2})\s*centavos?\b/gi, (m, sp, b) => sp + '0,' + pad(Number(b)));
  return s;
}

function dayRef(n) {
  const t = todayStr(), ym = n > Number(t.slice(8)) ? addMonths(t.slice(0, 7), -1) : t.slice(0, 7);
  return ym + '-' + pad(Math.min(n, daysIn(ym)));
}
/* tira a data da frase e devolve as duas coisas */
function pullDate(s) {
  let date = null;
  s = s.replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m, d, mo, y) => {
    let yy = y ? Number(y) : new Date().getFullYear(); if (yy < 100) yy += 2000;
    let c = yy + '-' + pad(Number(mo)) + '-' + pad(Number(d));
    if (!validDate(c)) return m;
    if (!y && dnum(c) - dnum(todayStr()) > 60 * 864e5) { const c2 = (yy - 1) + c.slice(4); if (validDate(c2)) c = c2; }
    date = c; return ' ';
  });
  if (!date) s = s.replace(/\bdia\s+(\d{1,2})\b/i, (m, d) => { const n = Number(d); if (n < 1 || n > 31) return m; date = dayRef(n); return ' '; });
  if (!date) {
    const p = plain(s), d = new Date();
    if (/\banteontem\b/.test(p)) { d.setDate(d.getDate() - 2); date = ymd(d); }
    else if (/\bontem\b/.test(p)) { d.setDate(d.getDate() - 1); date = ymd(d); }
    else if (/\bhoje\b/.test(p)) date = ymd(d);
    else {
      const m = p.match(/\b(?:n[ao]|de|d[ao]|ultim[ao]|ess[ae]|est[ae])\s+(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/);
      if (m) { let back = (d.getDay() - WD.indexOf(m[1]) + 7) % 7; if (!back) back = 7; d.setDate(d.getDate() - back); date = ymd(d); }
    }
  }
  return { s, date };
}
/* entre os números da frase, qual é o valor em dinheiro */
function pickAmount(s) {
  const lo = s.toLowerCase(); let best = null, m;
  AMT_RE.lastIndex = 0;
  while ((m = AMT_RE.exec(lo))) {
    const v = parseBRL(m[0]);
    if (!isFinite(v) || v <= 0) continue;
    const before = lo.slice(Math.max(0, m.index - 12), m.index), after = lo.slice(m.index + m[0].length, m.index + m[0].length + 10);
    if (/[a-zà-ú]$/.test(before) || /^[a-zà-ú%]/.test(after)) continue;
    let sc = 0;
    if (/r\$\s*$/.test(before) || /^\s*(reais|real|contos?|pilas?)\b/.test(after)) sc += 5;
    if (/[.,]\d/.test(m[0])) sc += 3;
    if (/\b(por|de|deu|foi|custou|paguei|gastei|recebi|ganhei|valor|total|saldo|tenho)\s*$/.test(before)) sc += 2;
    if (!best || sc > best.sc || (sc === best.sc && v > best.v)) best = { v, raw: m[0], i: m.index, sc };
  }
  return best;
}
function catOrNull(text, list) {
  const hay = ' ' + plain(text).replace(/[^a-z0-9 ]/g, ' ') + ' ';
  if (list && list !== CATS_OUT) { for (const c of list) if (c !== 'Outros' && hay.indexOf(' ' + plain(c) + ' ') >= 0) return c; return null; }
  const lo = plain(text);
  for (const k of KW) if (k[1].test(lo)) return k[0];
  for (const c of CATS_OUT) if (c !== 'Outros' && hay.indexOf(' ' + plain(c) + ' ') >= 0) return c;
  return null;
}
/* categoria que a pessoa já corrigiu à mão para um lançamento com o mesmo nome */
function learnedCat(desc, type) {
  const k = plain(desc); let best = null;
  if (!k) return null;
  for (const t of S.tx) if (t.cm && t.type === type && plain(t.desc) === k && (!best || t.cm > best.cm)) best = t;
  return best ? best.cat : null;
}
const payOf = p => /\bpix\b/.test(p) ? 'pix' : /\bdebito\b/.test(p) ? 'débito' : /\b(credito|cartao)\b/.test(p) ? 'crédito' : /\bdinheiro\b/.test(p) ? 'dinheiro' : /\bboleto\b/.test(p) ? 'boleto' : '';
function walletsIn(p) {
  const hay = ' ' + p.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ', out = [];
  for (const w of allWallets()) { const n = plain(w.name); if (n.length >= 3) { const i = hay.indexOf(' ' + n + ' '); if (i >= 0) out.push({ w, i }); } }
  out.sort((a, b) => a.i - b.i);
  return out.map(x => x.w);
}
function billIn(p) {
  const hay = ' ' + p.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' '; let best = null;
  for (const b of S.bills) { const n = plain(b.name); if (n.length >= 2 && hay.indexOf(' ' + n + ' ') >= 0 && (!best || n.length > plain(best.name).length)) best = b; }
  return best;
}
function nameFrom(s, amt, extra) {
  let t = amt ? s.slice(0, amt.i) + ' ' + s.slice(amt.i + amt.raw.length) : s;
  t = t.replace(/r\$/gi, ' ').replace(/[.,;:!?()"]+/g, ' ');
  const drop = new Set(extra || []);
  const d = t.split(/\s+/).filter(w => w && !STOP.has(plain(w)) && !drop.has(plain(w)) && !/^\d+$/.test(w)).join(' ').slice(0, 40);
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : '';
}
const say = reply => ({ reply, actions: [] });

/* ---------- um lançamento ---------- */
function parseEntry(seg, ctx) {
  const pd = pullDate(seg);
  let s = pd.s, parcelas = 1;
  s = s.replace(/\b(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas)\b/i, (m, n) => { parcelas = Number(n); return ' '; });
  const amt = pickAmount(s);
  if (!amt) return null;
  const p = plain(seg);
  const type = VERB_IN.test(p) ? 'in' : VERB_OUT.test(p) ? 'out' : (ctx.type || 'out');
  const ws = walletsIn(p).filter(w => w.type !== 'meta');
  let wallet = ws[0] || null;
  if (!wallet && /\b(vale|va|vr)\b/.test(p)) { const vs = allWallets().filter(w => w.type === 'vale'); if (vs.length === 1) wallet = vs[0]; }
  let cat;
  if (type === 'in') cat = catOrNull(seg, CATS_IN) || (/salario/.test(p) ? 'Salário' : /reembolso/.test(p) ? 'Reembolso' : /\b(freela|bico|extra|servico|venda|vendi)\b/.test(p) ? 'Renda extra' : 'Recebimentos');
  else cat = catOrNull(seg) || 'Outros';
  const act = { op: 'add', type, amount: amt.v, cat, date: pd.date || ctx.date || todayStr(), pay: payOf(p) };
  act.desc = nameFrom(s, amt, wallet ? plain(wallet.name).split(' ') : null) || cat;
  if (DESC_FIX[plain(act.desc)] && (plain(act.desc) !== 'transporte' || /(?:^|\s)(?:um|uma|n[ao]|d[ao]|de|pel[ao])\s+99(?![.,\d])/.test(p))) act.desc = DESC_FIX[plain(act.desc)];
  act.cat = learnedCat(act.desc, type) || act.cat;
  if (wallet && wallet.id !== 'main') act.wallet = wallet.id;
  if (parcelas >= 2 && type === 'out') act.parcelas = parcelas;
  return { act, ctx: { type, date: pd.date || ctx.date } };
}
function splitEntries(text) {
  const parts = text.split(/\s*;\s*|\n+|,\s+|\s+e\s+(?:tamb[eé]m\s+)?|\s+depois\s+/i).map(x => x.trim()).filter(Boolean);
  const has = x => !!pickAmount(pullDate(x).s.replace(/\b(?:em\s+)?\d{1,2}\s*(?:x|vezes|parcelas)\b/i, ' '));
  const out = []; let prefix = '';
  for (const part of parts) {
    if (has(part)) { out.push(prefix ? prefix + ' e ' + part : part); prefix = ''; }
    else if (out.length) out[out.length - 1] += ' e ' + part;
    else prefix = prefix ? prefix + ' e ' + part : part;
  }
  return out;
}

/* ---------- pedidos que não são um gasto simples ---------- */
function parseCommand(text, p) {
  const cur = curYm();
  const pd = pullDate(text), amt = pickAmount(pd.s);
  const found = walletsIn(p), verbPay = /\b(paguei|pagamos|pago|quitei|quitamos)\b/.test(p);

  if (/^(apaga|apague|apagar|desfaz|desfaca|desfazer|remove|remover|exclui|excluir|cancela|cancelar)\b/.test(p) && (/\b(ultimo|ultima|lancamento|isso)\b/.test(p) || p.split(' ').length === 1)) {
    const last = S.tx.slice().sort((a, b) => a.created < b.created ? 1 : -1)[0];
    return last ? { reply: 'Apaguei o último lançamento.', actions: [{ op: 'delete', id: last.id }] } : say('Não há lançamentos para apagar.');
  }

  if (/\blimite\b/.test(p) && !/^(quanto|qual|quais|como)\b/.test(p)) {
    const cat = catOrNull(text);
    if (!cat) return say('Diga a categoria, por exemplo: limite de 800 no mercado. As categorias são: ' + CATS_OUT.join(', ') + '.');
    if (/\b(tirar|tira|remover|remove|sem|apagar|apaga)\b/.test(p)) return { reply: 'Limite removido.', actions: [{ op: 'set_limit', cat, amount: 0 }] };
    if (!amt) return say('Diga o valor, por exemplo: limite de 800 no mercado.');
    return { reply: 'Limite anotado.', actions: [{ op: 'set_limit', cat, amount: amt.v }] };
  }

  if (/\bfatura\b/.test(p) && verbPay) {
    const cs = cards(), card = found.find(w => w.type === 'cartao') || (cs.length === 1 ? cs[0] : null);
    if (!card) return say(cs.length ? 'De qual cartão é a fatura? Diga o nome do cartão.' : 'Cadastre o cartão em Ajustes antes de registrar o pagamento da fatura.');
    const F = openFat(card), amount = amt ? amt.v : fatura(card, F).open / 100;
    if (!amount) return say('Não encontrei fatura em aberto no ' + card.name + '. Diga o valor que você pagou.');
    return { reply: 'Pagamento da fatura anotado.', actions: [{ op: 'transfer', from: 'main', to: card.id, amount, date: pd.date || todayStr(), ym: F, desc: 'Fatura ' + card.name }] };
  }

  const gs = goals(), goalHit = found.find(w => w.type === 'meta');
  if (/\b(resgatei|retirei|tirei|saquei|peguei)\b/.test(p) && (goalHit || (/\b(meta|reserva)\b/.test(p) && gs.length === 1))) {
    const g = goalHit || gs[0];
    if (!amt) return say('Diga quanto você resgatou de ' + g.name + '.');
    return { reply: 'Resgate anotado.', actions: [{ op: 'transfer', from: g.id, to: 'main', amount: amt.v, date: pd.date || todayStr(), desc: 'Resgate de ' + g.name }] };
  }
  if (/\b(guardei|guardamos|poupei|reservei|economizei)\b/.test(p) || (goalHit && /\b(coloquei|botei|depositei|separei|mandei|transferi)\b/.test(p))) {
    if (!gs.length) return say('Você ainda não tem uma meta. Diga, por exemplo: criar meta viagem de 5000.');
    const g = goalHit || (gs.length === 1 ? gs[0] : null);
    if (!g) return say('Para qual meta? Você tem: ' + gs.map(x => x.name).join(', ') + '.');
    if (!amt) return say('Diga quanto você guardou para ' + g.name + '.');
    return { reply: 'Guardado.', actions: [{ op: 'transfer', from: 'main', to: g.id, amount: amt.v, date: pd.date || todayStr(), desc: 'Guardado para ' + g.name }] };
  }
  if ((/\bmeta\b/.test(p) && /\b(criar|cria|crie|nova|novo|quero|abrir|fazer)\b/.test(p)) || /\bjuntar\b/.test(p)) {
    const name = nameFrom(pd.s, amt, ['criar', 'cria', 'crie', 'nova', 'novo', 'quero', 'abrir', 'fazer', 'meta', 'juntar', 'objetivo', 'guardar', 'economizar', 'ate', 'chamada', 'nome']) || 'Meta';
    if (gs.some(g => plain(g.name) === plain(name))) return say('Você já tem a meta ' + name + '. Para guardar nela, diga: guardei 200 para ' + name + '.');
    return { reply: 'Meta criada.', actions: [{ op: 'add_goal', name, target: amt ? amt.v : 0 }] };
  }
  if (/\b(saquei|saque)\b/.test(p) && amt) {
    const cash = allWallets().filter(w => w.type === 'dinheiro');
    if (cash.length === 1) return { reply: 'Saque anotado.', actions: [{ op: 'transfer', from: 'main', to: cash[0].id, amount: amt.v, date: pd.date || todayStr(), desc: 'Saque' }] };
    return say('Para registrar saques, crie uma carteira do tipo Dinheiro em Ajustes. O dinheiro sacado passa a aparecer nela.');
  }
  if (/\b(transferi|movi|passei)\b/.test(p) && amt) {
    const others = found.filter(w => w.id !== 'main');
    if (found.length >= 2) return { reply: 'Transferência anotada.', actions: [{ op: 'transfer', from: found[0].id, to: found[1].id, amount: amt.v, date: pd.date || todayStr() }] };
    if (others.length === 1) return { reply: 'Transferência anotada.', actions: [{ op: 'transfer', from: 'main', to: others[0].id, amount: amt.v, date: pd.date || todayStr() }] };
  }

  if (/\b(todo dia|todo mes|todos os meses|vence dia|vence no dia|vence todo|vencimento dia|vencimento no dia|conta fixa|conta a pagar|nova conta)\b/.test(p)) {
    const dm = text.match(/\bdia\s+(\d{1,2})\b/i), rest = text.replace(/\bdia\s+\d{1,2}\b/i, ' '), a2 = pickAmount(rest);
    if (!a2) return say('Diga o valor da conta, por exemplo: conta de luz 180 todo dia 10.');
    if (!dm) return say('Em que dia ela vence? Diga, por exemplo: conta de luz 180 todo dia 10.');
    const name = nameFrom(rest, a2, ['conta', 'fixa', 'pagar', 'todo', 'todos', 'mes', 'meses', 'vence', 'vencimento', 'nova', 'cadastrar', 'cadastra', 'adicionar', 'adiciona', 'criar', 'cria']) || 'Conta';
    return { reply: 'Conta a pagar cadastrada.', actions: [{ op: 'add_bill', name, amount: a2.v, day: Number(dm[1]), cat: catOrNull(text) || 'Contas', rec: true }] };
  }
  if (verbPay) {
    const b = billIn(p);
    if (b) {
      const a = { op: 'pay_bill', id: b.id, pay: payOf(p) };
      if (amt) a.amount = amt.v;
      if (pd.date) a.date = pd.date;
      return { reply: 'Pagamento anotado.', actions: [a] };
    }
  }

  if (amt && !VERB_OUT.test(p) && !VERB_IN.test(p) && (/\bsaldo\b/.test(p) || /\btenho\s+(r\$\s*)?\d/.test(p) || /\bcomec(ei|amos|o)\b.*\bcom\b/.test(p))) {
    let w = found.find(isSpend) || null;
    if (!w && /\bdinheiro\b/.test(p)) { const c = allWallets().filter(x => x.type === 'dinheiro'); if (c.length === 1) w = c[0]; }
    const wid = w ? w.id : 'main';
    if (/\b(tenho|agora|atual|hoje)\b/.test(p)) {
      let d = 0; for (const t of monthTx(cur)) d += delta(t, wid);
      return { reply: 'Ajustei o saldo inicial para que o saldo de hoje' + (w ? ' em ' + w.name : '') + ' fique em ' + brl(Math.round(amt.v * 100)) + '.', actions: [{ op: 'set_start', ym: cur, amount: (Math.round(amt.v * 100) - d) / 100, wallet: wid }] };
    }
    return { reply: 'Saldo do mês anotado.', actions: [{ op: 'set_start', ym: cur, amount: amt.v, wallet: wid }] };
  }
  return null;
}

/* ---------- perguntas ---------- */
const looksQuestion = p => /\?/.test(p) || /^(quanto|quanta|quantos|qual|quais|como esta|como estao|o que vence|que contas|resumo|resuma|mostra|mostrar|me diz|me fala|lista|listar|onde (eu )?(posso|da pra)|como (eu )?(posso )?(economiz|reduz|gast))/.test(p) || /^(meu )?saldo$/.test(p);
function periodOf(p) {
  const now = new Date(), t = todayStr(), cur = t.slice(0, 7);
  const d = n => { const x = new Date(now); x.setDate(x.getDate() - n); return ymd(x); };
  const month = m => ({ a: m + '-01', b: m + '-' + pad(daysIn(m)), label: 'em ' + mesNome(m), ym: m });
  if (/\banteontem\b/.test(p)) return { a: d(2), b: d(2), label: 'anteontem' };
  if (/\bontem\b/.test(p)) return { a: d(1), b: d(1), label: 'ontem' };
  if (/\bhoje\b/.test(p)) return { a: t, b: t, label: 'hoje' };
  const dow = (now.getDay() + 6) % 7;
  if (/\bsemana passada\b/.test(p)) return { a: d(dow + 7), b: d(dow + 1), label: 'na semana passada' };
  if (/\bsemana\b/.test(p)) return { a: d(dow), b: t, label: 'nesta semana' };
  if (/\bmes passado\b/.test(p)) return month(addMonths(cur, -1));
  for (let i = 0; i < 12; i++) if (new RegExp('\\b' + plain(MESES[i]) + '\\b').test(p)) {
    const y = now.getFullYear(), m = y + '-' + pad(i + 1);
    return month(m > cur ? (y - 1) + '-' + pad(i + 1) : m);
  }
  return month(cur);
}
function localAnswer(text, p) {
  const cur = curYm(), per = periodOf(p);
  if (/\b(vence|vencem|vencendo|falta pagar|a pagar|boletos?|contas do mes|que contas)\b/.test(p)) {
    const pend = billsFor(cur).filter(b => !b.paid);
    if (!pend.length) return billsFor(cur).length ? 'Está tudo pago em ' + mesNome(cur) + '.' : 'Você ainda não cadastrou contas a pagar. Diga, por exemplo: conta de luz 180 todo dia 10.';
    return 'Falta pagar ' + brl(pendingOf(cur)) + ' em ' + mesNome(cur) + ': ' + pend.map(b => b.name + ' ' + brl(b.open) + ' (' + dueStatus(b).text + ')').join('; ') + '.';
  }
  if (/\bfaturas?\b/.test(p)) {
    const cs = cards();
    if (!cs.length) return 'Você ainda não cadastrou um cartão de crédito. Faça isso em Ajustes.';
    return cs.map(c => { const F = openFat(c), f = fatura(c, F); return c.name + ': fatura de ' + mesNome(F) + ' em ' + brl(f.open) + ', total a pagar ' + brl(Math.max(0, -allBal(c))); }).join('. ') + '.';
  }
  if (/\b(metas?|guardado|guardei|juntei)\b/.test(p)) {
    const gs = goals();
    if (!gs.length) return 'Você ainda não tem metas. Diga, por exemplo: criar meta viagem de 5000.';
    return gs.map(g => { const v = allBal(g); return g.name + ': ' + brl(v) + (g.target ? ' de ' + brl(g.target) + ' (' + Math.floor(v / g.target * 100) + '%)' : ''); }).join('. ') + '.';
  }
  if (/\blimites?\b/.test(p)) {
    const ks = Object.keys(S.limits);
    if (!ks.length) return 'Você ainda não definiu limites. Diga, por exemplo: limite de 800 no mercado.';
    return ks.map(c => c + ': ' + brl(catSpent(cur, c)) + ' de ' + brl(S.limits[c])).join('. ') + '.';
  }
  if (/\b(saldo|quanto (eu )?tenho|sobrou|sobra|sobrando|posso gastar|da pra gastar)\b/.test(p)) {
    const bal = balanceOf(cur), pend = pendingOf(cur), ws = allWallets().filter(isSpend);
    let r = 'Seu saldo de ' + mesNome(cur) + ' é ' + brl(bal) + '.';
    if (ws.length > 1) r += ' ' + ws.map(w => w.name + ': ' + brl(balW(cur, w.id))).join('; ') + '.';
    if (pend) r += ' Ainda falta pagar ' + brl(pend) + ' em contas.';
    const left = daysIn(cur) - new Date().getDate() + 1, free = bal - pend;
    if (free > 0 && left > 1) r += ' Dá para gastar ' + brl(Math.floor(free / left)) + ' por dia até o fim do mês.';
    return r;
  }
  const inRange = t => t.date >= per.a && t.date <= per.b;
  if (/\b(recebi|recebemos|entrou|ganhei|entradas|receitas|receita)\b/.test(p)) {
    const list = S.tx.filter(t => t.type === 'in' && inRange(t)), sum = list.reduce((s, t) => s + t.cents, 0);
    return list.length ? 'Você recebeu ' + brl(sum) + ' ' + per.label + ', em ' + plural(list.length, 'entrada', 'entradas') + '.' : 'Não há entradas anotadas ' + per.label + '.';
  }
  if (/\b(gastei|gastamos|gasto|gastos|saiu|despesas?|saidas|resumo|resuma|maior|maiores)\b/.test(p)) {
    const cat = catOrNull(text);
    const list = S.tx.filter(t => t.type === 'out' && inRange(t) && (!cat || t.cat === cat)), sum = list.reduce((s, t) => s + t.cents, 0);
    if (!list.length) return 'Não há gastos anotados ' + (cat ? 'em ' + cat + ' ' : '') + per.label + '.';
    let r = 'Você gastou ' + brl(sum) + (cat ? ' em ' + cat : '') + ' ' + per.label + ', em ' + plural(list.length, 'lançamento', 'lançamentos') + '.';
    if (!cat && list.length > 1) {
      const by = {}; for (const t of list) by[t.cat] = (by[t.cat] || 0) + t.cents;
      r += ' Onde mais foi: ' + Object.keys(by).sort((a, b) => by[b] - by[a]).slice(0, 3).map(c => c + ' ' + brl(by[c])).join(', ') + '.';
    }
    const top = list.slice().sort((a, b) => b.cents - a.cents)[0];
    if (list.length > 1) r += ' O maior foi ' + top.desc + ', ' + brl(top.cents) + '.';
    if (cat && S.limits[cat] && per.ym === cur) r += ' O limite de ' + cat + ' é ' + brl(S.limits[cat]) + '.';
    return r;
  }
  return 'Sei responder sobre saldo, gastos (hoje, ontem, na semana, no mês, por categoria), entradas, contas a vencer, fatura, metas e limites. Tente: "quanto gastei esta semana?" ou "qual meu saldo?".';
}

/* ---------- entrada principal ---------- */
function localParse(text, files) {
  if (!text) return say(files && files.length ? 'Não consigo ler fotos nem arquivos aqui. Escreva o valor que eu anoto.' : 'Escreva o que gastou ou recebeu.');
  const norm = preNorm(text), p = plain(norm);
  if (looksQuestion(p)) return say(localAnswer(norm, p));
  const cmd = parseCommand(norm, p);
  if (cmd) return cmd;
  const acts = []; let ctx = { type: null, date: null };
  for (const seg of splitEntries(norm)) { const r = parseEntry(seg, ctx); if (r) { acts.push(r.act); ctx = r.ctx; } }
  if (!acts.length) return say(/\d/.test(norm) ? AJUDA : 'Não achei um valor na mensagem. ' + AJUDA.replace('Não entendi. ', ''));
  const allIn = acts.every(a => a.type === 'in'), allOut = acts.every(a => a.type === 'out');
  return { reply: acts.length > 1 ? 'Anotei ' + acts.length + ' lançamentos.' : allIn ? 'Entrada anotada.' : allOut ? 'Saída anotada.' : 'Anotado.', actions: acts };
}
