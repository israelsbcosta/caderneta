'use strict';
/* IA na versão fora do Claude. Usa a chave da API da Anthropic que a pessoa cola em Ajustes.
   A chave fica só neste aparelho (localStorage), não entra no backup e só é enviada para api.anthropic.com.
   Sem build nem servidor, a chamada é feita com fetch direto na Messages API. */

const LS_IA_KEY = 'caderneta.ia.chave', LS_IA_MODEL = 'caderneta.ia.modelo';
const IA_API = 'https://api.anthropic.com/v1';
const IA_MODELS = [
  { v: 'claude-opus-5-5', t: 'Opus 5.5: o mais capaz (padrão)' },
  { v: 'claude-sonnet-5-5', t: 'Sonnet 5.5: equilíbrio' },
  { v: 'claude-haiku-5-5', t: 'Haiku 5.5: o mais barato' }];
const IA_SYSTEM = 'Você é o motor da Caderneta, um aplicativo de finanças pessoais em português do Brasil. Siga as instruções da mensagem e responda somente com um objeto JSON válido, sem texto antes ou depois e sem cercas de código.';
const IA_IMG_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

const iaKey = () => { try { return localStorage.getItem(LS_IA_KEY) || ''; } catch (e) { return ''; } };
const iaModel = () => { let m = ''; try { m = localStorage.getItem(LS_IA_MODEL) || ''; } catch (e) {} return IA_MODELS.some(x => x.v === m) ? m : IA_MODELS[0].v; };
/* o último cabeçalho é o que a API exige para aceitar chamadas feitas direto do navegador */
const iaHeaders = key => ({ 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' });
const iaSleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); rej({ code: 'cancelled' }); }, { once: true });
});

function iaError(status, type, msg) {
  if (status === 401) return { userMsg: /^CORS requests are not allowed/i.test(msg)
    ? 'A sua organização na Anthropic não aceita chamadas feitas pelo navegador. Use uma chave de outra organização.'
    : 'A chave da IA não foi aceita. Confira ou troque a chave em Ajustes.' };
  if (status === 402 || type === 'billing_error' || /credit balance/i.test(msg)) return { userMsg: 'Os créditos da sua conta na Anthropic acabaram. Coloque créditos no painel da Anthropic e tente de novo.' };
  if (status === 403) return { userMsg: 'Esta chave não tem permissão para usar a IA. Confira a chave no painel da Anthropic.' };
  if (status === 404) return { userMsg: 'O modelo escolhido não está disponível para esta chave. Escolha outro em Ajustes.' };
  if (status === 413 || type === 'request_too_large' || /prompt is too long/i.test(msg)) return { code: 'prompt_too_large' };
  if (status === 429) return { code: 'rate_limited' };
  return { code: 'api_error', status };
}

/* uma chamada, com até duas novas tentativas quando a API está ocupada */
async function iaFetch(path, init, signal) {
  const key = iaKey();
  if (!key) throw { code: 'not_granted' };
  for (let attempt = 0; ; attempt++) {
    let res;
    try { res = await fetch(IA_API + path, Object.assign({ signal }, init, { headers: Object.assign(iaHeaders(key), init.headers || {}) })); }
    catch (e) { throw (e && e.name === 'AbortError') || (signal && signal.aborted) ? { code: 'cancelled' } : { code: 'offline' }; }
    if (res.ok) return res.json();
    let err = null; try { err = (await res.json()).error; } catch (e) {}
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      const ra = Number(res.headers.get('retry-after'));
      await iaSleep(isFinite(ra) && ra > 0 ? Math.min(ra, 20) * 1000 : 1500 * (attempt + 1), signal);
      continue;
    }
    const e = iaError(res.status, err && err.type || '', err && err.message || '');
    e.raw = err && err.message || '';
    throw e;
  }
}

const iaB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
/* foto de celular é grande: reduz para 1568 px no lado maior, o bastante para ler comprovante, e manda em JPEG */
async function iaImage(blob) {
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch (e) { throw { code: 'image_rejected' }; }
  const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const out = await new Promise(res => c.toBlob(res, 'image/jpeg', .85));
  if (!out) throw { code: 'image_rejected' };
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: await iaB64(out) } };
}
function iaParse(text) {
  const t = String(text || '').replace(/^\s*```(?:json)?/i, '').replace(/```\s*$/, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a < 0 || b <= a) throw { code: 'invalid_json' };
  try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { throw { code: 'invalid_json' }; }
}

/* mesmo formato do "sample.json" da versão do Claude: recebe o pedido pronto e devolve o objeto da resposta */
async function iaJson(prompt, opts) {
  opts = opts || {};
  const content = [];
  for (const b of (opts.images || [])) content.push(await iaImage(b));
  content.push({ type: 'text', text: prompt });
  const model = iaModel();
  const body = {
    model, max_tokens: 16000, system: IA_SYSTEM,
    /* lançamento simples pede pouco esforço; pergunta, foto ou extrato pedem mais */
    output_config: { effort: opts.modelTier === 'quick' ? 'low' : 'medium' },
    messages: [{ role: 'user', content }]
  };
  const send = fb => iaFetch('/messages', {
    method: 'POST',
    headers: fb ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {},
    body: JSON.stringify(fb ? Object.assign({ fallbacks: 'default' }, body) : body)
  }, opts.signal);
  /* se o modelo recusar por engano, a própria API repete o pedido em outro modelo (o Haiku 5.5 não tem essa opção) */
  const fb = model !== 'claude-haiku-5-5';
  let msg;
  try { msg = await send(fb); }
  catch (e) { if (fb && e && e.status === 400 && /fallback|beta/i.test(e.raw || '')) msg = await send(false); else throw e; }
  if (msg.stop_reason === 'refusal') throw { code: 'refused' };
  const text = (msg.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  if (!text.trim()) throw { code: 'empty_completion' };
  return iaParse(text);
}

/* liga ou desliga a IA conforme existe chave guardada */
function iaStart() {
  const on = !!iaKey();
  sample = on ? { json: iaJson } : null;
  aiOff = false;
  imgLimits = on ? { mediaTypes: IA_IMG_TYPES, maxCount: 6 } : null;
  $('#btn-attach').hidden = !on;
}
/* confere a chave sem gastar nada: só pergunta à API se o modelo existe para ela */
async function iaTest() {
  try { await iaFetch('/models/' + iaModel(), { method: 'GET' }); return { ok: true }; }
  catch (e) {
    if (e && e.userMsg) return { ok: false, msg: e.userMsg };
    return { ok: null, msg: e && e.code === 'offline' ? 'Não consegui conferir a chave agora (sem internet?).' : 'Não consegui conferir a chave agora. Tente de novo em instantes.' };
  }
}

let iaDelArmed = false, iaBusy = false, iaNote = '';
function iaSection() {
  const sec = h('section', { class: 'sec' }, h('h2', { text: 'Inteligência artificial' }));
  const key = iaKey(), status = h('p', { class: 'muted', role: 'status', text: iaNote }); iaNote = '';
  if (!key) {
    const inp = h('input', { id: 'ia-key', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'sk-ant-…' });
    const save = async () => {
      const v = inp.value.trim();
      if (iaBusy) return;
      if (!/^sk-ant-/.test(v) || v.length < 30) { status.textContent = 'A chave começa com "sk-ant-". Copie a chave inteira no painel da Anthropic.'; return; }
      if (/^sk-ant-admin/.test(v)) { status.textContent = 'Essa é uma chave de administração. Crie uma chave comum em "API keys".'; return; }
      try { localStorage.setItem(LS_IA_KEY, v); } catch (e) { status.textContent = 'Este navegador não deixou guardar a chave.'; return; }
      iaBusy = true; status.textContent = 'Conferindo a chave…';
      const r = await iaTest(); iaBusy = false;
      if (r.ok === false) { try { localStorage.removeItem(LS_IA_KEY); } catch (e) {} status.textContent = r.msg; return; }
      iaStart();
      iaNote = r.ok ? 'Chave conferida. A IA está ligada.' : 'Chave guardada. ' + r.msg;
      renderAjustes(); toast('IA ligada');
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    sec.append(
      h('p', { text: 'Desligada. Hoje a Caderneta entende frases simples sozinha. Com a IA ela conversa, responde perguntas sobre os seus gastos e lê foto de comprovante, nota e extrato.' }),
      h('p', { class: 'muted', text: 'A IA é da Anthropic e é paga por uso, em uma conta separada do Claude.ai:' }),
      h('ol', { class: 'steps' },
        h('li', {}, 'Entre em ', h('a', { href: 'https://platform.claude.com/', target: '_blank', rel: 'noopener', text: 'platform.claude.com' }), ' e crie a conta.'),
        h('li', { text: 'Coloque créditos e defina um limite de gasto por mês.' }),
        h('li', { text: 'Em "API keys", crie uma chave e cole aqui.' })),
      h('div', { class: 'field' }, h('label', { for: 'ia-key', text: 'Chave da API' }), inp),
      h('div', { class: 'tool-actions' }, h('button', { type: 'button', class: 'btn sm', text: 'Guardar chave', onclick: save })),
      status,
      h('p', { class: 'muted', text: 'A chave fica só neste aparelho, não entra no backup e só é enviada para a Anthropic. Não mostre a chave a ninguém.' }));
    return sec;
  }
  const sel = h('select', { id: 'ia-model' });
  fillSelect(sel, IA_MODELS, iaModel());
  sel.addEventListener('change', () => { try { localStorage.setItem(LS_IA_MODEL, sel.value); } catch (e) {} toast('Modelo trocado'); });
  sec.append(
    h('p', { text: 'Ligada, com a chave terminada em ' + key.slice(-4) + '. Na Conversa você pode perguntar sobre os seus gastos e mandar foto de comprovante.' }),
    h('div', { class: 'field' }, h('label', { for: 'ia-model', text: 'Modelo' }), sel),
    h('p', { class: 'muted', text: 'Cada mensagem custa, em dólar, perto de 3 centavos no Opus, 1,5 centavo no Sonnet e menos de 0,1 centavo no Haiku. Foto e extrato custam um pouco mais. O valor é cobrado na sua conta da Anthropic.' }),
    h('div', { class: 'tool-actions' },
      h('button', { type: 'button', class: 'btn sm ghost', text: 'Testar a chave', onclick: async () => {
        if (iaBusy) return;
        iaBusy = true; status.textContent = 'Conferindo a chave…';
        const r = await iaTest(); iaBusy = false;
        status.textContent = r.ok ? 'A chave está funcionando.' : r.msg;
      } }),
      h('button', { type: 'button', class: 'btn sm danger', text: iaDelArmed ? 'Toque de novo para remover' : 'Remover chave', onclick: () => {
        if (!iaDelArmed) { iaDelArmed = true; renderAjustes(); return; }
        iaDelArmed = false;
        try { localStorage.removeItem(LS_IA_KEY); } catch (e) {}
        iaStart(); iaNote = 'Chave removida deste aparelho. Para cancelá-la de vez, apague-a também no painel da Anthropic.';
        renderAjustes(); toast('IA desligada');
      } })),
    status,
    h('p', { class: 'muted', text: 'Com a IA ligada, cada mensagem envia para a Anthropic o seu texto, as fotos e um resumo dos seus lançamentos, para ela conseguir responder. Sem internet, a Caderneta volta a entender só frases simples.' }));
  return sec;
}
