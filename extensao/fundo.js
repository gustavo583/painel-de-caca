// FUNDO: guarda as contas no armazenamento do próprio navegador ou app e, se você ligar o celular,
// manda um resumo para o SEU app na Vercel (o único endereço que o manifesto permite).
importScripts('nucleo.js');
const APP = 'https://seu-painel.vercel.app'; // o único endereço para onde algo pode ir
const { aplicar, contaVazia, juntarVendas, pacote, textoShiny } = PainelNucleo;

const PADRAO = { contas: {}, vendas: [], formatos: {}, ligacao: null };
const ENVIO_MS = 120_000; // 4 contas a cada 2 minutos cabem com folga no plano gratuito
const PARADO_MS = 5 * 60_000;
let memoria = null;
let carregando = null;
let timer = null;
const mudou = new Set();

const carregar = () => (carregando ??= chrome.storage.local.get(PADRAO).then((d) => { memoria = d; }));

function salvarLogo(chave) {
  mudou.add(chave);
  timer ??= setTimeout(() => {
    timer = null;
    const partes = Object.fromEntries([...mudou].map((k) => [k, memoria[k]]));
    mudou.clear();
    chrome.storage.local.set(partes).catch((e) => console.error('Não foi possível guardar os dados:', e));
  }, 1000);
}

// ---------------------------------------------------------------- envio para o celular
const envios = {}; // conta -> { proximo, ocupado }

function novidades(c, agora) {
  const lista = [];
  const desde = memoria.ligacao.desde;
  for (const s of c.shinys) {
    if (s.quando < desde) break;
    if (s.avisado) continue;
    // A nota (captura) e o nome (fuga) podem chegar um instante depois: espera um pouco por eles.
    const falta = s.pego ? s.pokemon.nota === null : !s.nome;
    if (falta && agora - s.quando < (s.pego ? 30_000 : 5000)) continue;
    lista.unshift({ tipo: s.pego ? 'capturado' : 'escapou', texto: textoShiny(s, memoria.vendas), feito: () => { s.avisado = true; } });
  }
  for (const a of c.atividade) {
    if (a.tipo === 'boss' && a.quando >= desde && !a.avisado) lista.push({ tipo: 'boss', texto: a.texto, feito: () => { a.avisado = true; } });
  }
  const parado = c.ultimaBatalha > 0 && agora - c.ultimaBatalha > PARADO_MS;
  if (parado !== Boolean(c.paradoAvisado)) {
    lista.push({ tipo: 'parou', texto: parado ? 'O jogo está aberto, mas sem batalha há 5 minutos.' : 'A conta voltou a caçar.', feito: () => { c.paradoAvisado = parado; } });
  }
  return lista;
}

async function enviar(nome, agora) {
  const l = memoria.ligacao;
  const c = memoria.contas[nome];
  if (!l || !c?.ultimaMsg) return;
  const e = (envios[nome] ??= { proximo: 0, ocupado: false });
  if (e.ocupado || agora < (e.espera ?? 0)) return;
  const novas = novidades(c, agora);
  if (!novas.length && agora < e.proximo) return;
  e.ocupado = true;
  let falha = null;
  try {
    const r = await fetch(`${APP}/api/enviar`, {
      method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${l.chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ conta: nome, dados: pacote(c, memoria.vendas, agora), novidades: novas.map(({ tipo, texto }) => ({ tipo, texto })) }),
    });
    if (r.ok) {
      for (const x of novas) x.feito();
      if (novas.length) salvarLogo('contas');
      e.proximo = agora + ENVIO_MS;
    } else {
      falha = (await r.json().catch(() => null))?.erro?.slice?.(0, 200) ?? `O servidor respondeu ${r.status}.`;
      e.espera = agora + (r.status < 500 ? 10 * 60_000 : 60_000);
    }
  } catch {
    falha = 'Sem conexão com o app. Vou tentar de novo sozinho.';
    e.espera = agora + 60_000;
  }
  e.ocupado = false;
  if (memoria.ligacao !== l) return; // desligou ou trocou no meio do envio
  l.falha = falha;
  if (!falha) l.enviado = agora;
  salvarLogo('ligacao');
}

// Troca o código do app, que dura 15 minutos, por uma chave só desta conta. A chave só serve para enviar.
async function ligar(texto) {
  const codigo = /^https:\/\/seu-painel\.vercel\.app\/#ligar=([\w-]{43})$/.exec(String(texto).trim())?.[1];
  if (!codigo) return 'Código incompleto. Copie de novo no app do celular.';
  let chave;
  try {
    const r = await fetch(`${APP}/api/ligar`, { method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${codigo}` } });
    const d = await r.json();
    if (!r.ok) return String(d.erro ?? 'O app recusou o código.').slice(0, 200);
    chave = d.chave;
  } catch { return 'Sem conexão com o app. Tente de novo.'; }
  if (!/^[\w-]{12}\.[\w-]{43}$/.test(chave)) return 'O app respondeu algo inesperado. Tente de novo.';
  memoria.ligacao = { chave, desde: Date.now(), enviado: null, falha: null };
  for (const k of Object.keys(envios)) delete envios[k];
  salvarLogo('ligacao');
  return null;
}

// O que vem da página do jogo é tratado como suspeito: só tipos conhecidos, e nomes que não mexem no próprio JavaScript.
const TIPOS = new Set(['conta', 'colecao', 'shinyMudou', 'nota', 'sairam', 'batalha', 'pulso', 'vendas', 'formato', 'totais', 'inicial', 'sessao', 'capturasAntigas']);
const nomeSeguro = (x, max) => typeof x === 'string' && x.length > 0 && x.length <= max && !(x in {});
const MAX_CONTAS = 8;

chrome.runtime.onMessage.addListener((m, origem, responder) => {
  if (origem.id !== chrome.runtime.id) return false;
  (async () => {
    await carregar();
    if (m.op === 'ler') {
      const { ligacao, ...resto } = memoria;
      responder({ ...resto, ligacao: ligacao && { enviado: ligacao.enviado, falha: ligacao.falha } });
      return;
    }
    if (m.op === 'ligar') {
      const falha = await ligar(m.codigo);
      if (!falha) await Promise.all(Object.keys(memoria.contas).map((nome) => enviar(nome, Date.now())));
      responder({ falha: falha ?? memoria.ligacao.falha });
      return;
    }
    if (m.op === 'desligar') {
      memoria.ligacao = null;
      salvarLogo('ligacao');
      responder({ ok: true });
      return;
    }
    if (m.op === 'apagar') {
      clearTimeout(timer);
      timer = null;
      mudou.clear();
      memoria = structuredClone(PADRAO);
      await chrome.storage.local.clear();
    } else if (m.op === 'leitura' && TIPOS.has(m.tipo) && m.dados != null) {
      if (m.tipo === 'formato') {
        const r = m.dados.rotulo;
        if (nomeSeguro(r, 80) && (r in memoria.formatos || Object.keys(memoria.formatos).length < 80)) memoria.formatos[r] = m.dados.formato;
      }
      else if (m.tipo === 'vendas') memoria.vendas = juntarVendas(memoria.vendas, m.dados, Date.now());
      else {
        const nome = m.conta ?? 'Minha conta';
        if (!nomeSeguro(nome, 40) || (!memoria.contas[nome] && Object.keys(memoria.contas).length >= MAX_CONTAS)) { responder({ ok: false }); return; }
        aplicar((memoria.contas[nome] ??= contaVazia()), m.tipo, m.dados, Date.now());
        enviar(nome, Date.now());
      }
      salvarLogo({ formato: 'formatos', vendas: 'vendas' }[m.tipo] ?? 'contas');
    }
    responder({ ok: true });
  })().catch((e) => { console.warn('Mensagem ignorada:', e.message); responder({ ok: false }); });
  return true;
});

// O painel abre pelo ícone da extensão, em cima do jogo. Nada é desenhado na tela do jogo.
chrome.action?.onClicked?.addListener(() => chrome.tabs.create({ url: chrome.runtime.getURL('painel.html') }));
