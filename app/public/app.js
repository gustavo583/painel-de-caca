import { INICIAIS, TELAS, ficha, preparar } from './telas.js';

const $ = (i) => document.getElementById(i);
const TELAS_DO_APP = ['agora', 'shinys', 'relatorio', 'avisos', 'seguranca'];
const ABAS = {
  agora: ['Agora', 'M3 12a9 9 0 0 1 18 0 9 9 0 0 1-18 0h6m6 0h6M9 12a3 3 0 0 1 6 0 3 3 0 0 1-6 0'],
  shinys: ['Shinys', 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z'],
  relatorio: ['Relatório', 'M5 20V11M12 20V4M19 20v-6'],
  avisos: ['Avisos', 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 22h4'],
};
const u = { conta: -1, nome: null, per: 1, filtro: 'todos', codigo: null, remover: null, autorizacao: null, aparelho: 'desligado' };
const iphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let dados = null;
let M = null;
let aviso = '';
let conferido = false;
// O link de criação traz um código depois do #, que o navegador não manda na visita.
const codigoInicial = /^#criar=([\w-]{32})$/.exec(location.hash)?.[1];

async function api(acao, corpo) {
  let r;
  try {
    r = await fetch(`/api/${acao}`, corpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : {});
  } catch {
    throw Object.assign(new Error('Sem internet. Tente de novo em instantes.'), { rede: true });
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erro ?? 'O servidor falhou. Tente de novo.'), { status: r.status });
  return d;
}

const lembrar = (d) => { try { if (d) localStorage.setItem('ultimos', JSON.stringify(d)); else localStorage.removeItem('ultimos'); } catch { /* sem espaço: só perde o modo sem internet */ } };
const lembrados = () => { try { return JSON.parse(localStorage.getItem('ultimos')); } catch { return null; } };
const aba = () => (TELAS_DO_APP.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'agora');

function desenhar(topo = false) {
  if (!dados) return;
  // Com internet, a hora do servidor vale mais que a do celular; sem ela, a idade dos dados aparece.
  M = preparar(dados, Date.now() + dados.diferenca);
  u.conta = u.nome === null ? -1 : M.C.findIndex((c) => c.nome === u.nome);
  const a = aba();
  $('app').className = '';
  $('contas').hidden = ['avisos', 'seguranca'].includes(a) || M.C.length < 2;
  $('contas').replaceChildren(...[[-1, 'Todas'], ...M.C.map((c, i) => [i, c.nome])].map(([i, nome]) => {
    const b = document.createElement('button');
    b.textContent = nome;
    b.dataset.c = i;
    b.setAttribute('aria-pressed', String(i === u.conta));
    return b;
  }));
  $('tela').innerHTML = (aviso ? `<p class="alerta" role="status">${aviso}</p>` : '') + TELAS[a](M, u, dados);
  $('abas').innerHTML = Object.entries(ABAS).map(([x, [nome, d]]) => `<button data-t="${x}" ${x === a || (x === 'avisos' && a === 'seguranca') ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${nome}</button>`).join('');
  if (topo) {
    $('tela').scrollTop = 0;
    $('contas').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
}

// As telas de fora: criar, entrar, recuperar e guardar o código de recuperação.
const campo = (id, nome, extra) => `<div><label for="${id}">${nome}</label><input class="campo" id="${id}" required ${extra}></div>`;
const novaSenha = campo('senha', 'Senha nova', 'type="password" minlength="12" maxlength="200" autocomplete="new-password"') + campo('senha2', 'Repita a senha', 'type="password" autocomplete="new-password"');
const PORTAS = {
  criar: ['Crie a senha do seu painel. Use uma senha que você não usa em nenhum outro lugar, nem no jogo.', () => (codigoInicial ? '' : campo('codigo', 'Código de criação, do link que você recebeu', 'autocomplete="off"')) + novaSenha + '<p class="s">Pelo menos 12 caracteres. Três ou quatro palavras soltas funcionam bem.</p>', 'Criar o painel'],
  entrar: ['Entre para ver as suas contas.', () => campo('senha', 'Senha', 'type="password" autocomplete="current-password"') + campo('autorizacao', 'Código do outro aparelho', 'inputmode="numeric" autocomplete="one-time-code" maxlength="9"') + '<p class="s">Num aparelho que já entrou, abra Avisos, Segurança e toque em Autorizar outro aparelho.</p>', 'Entrar'],
  recuperar: ['Use o código de recuperação que você guardou. Todos os aparelhos saem e a senha muda.', () => campo('recuperacao', 'Código de recuperação', 'autocomplete="off" autocapitalize="characters"') + novaSenha, 'Trocar a senha e entrar'],
};
function porta(qual, mensagem = '') {
  dados = null;
  conferido = false;
  lembrar(null);
  if ($('ficha').open) $('ficha').close();
  const [frase, campos, botao] = PORTAS[qual];
  const instalar = qual !== 'recuperar' && iphone && !instalado ? '<p class="alerta">No iPhone, instale antes: toque em Compartilhar e em Adicionar à Tela de Início. Depois abra pelo ícone novo.</p>' : '';
  $('app').className = 'fora';
  $('tela').innerHTML = `<form class="porta" id="porta" data-qual="${qual}">${INICIAIS}<h1>Painel de caça</h1>${instalar}<p>${frase}</p>${campos()}<button class="acao">${botao}</button><p class="erro" id="erro" role="status"></p>${qual === 'entrar' ? '<button type="button" class="acao leve" data-porta="recuperar">Perdi a senha ou os aparelhos</button>' : qual === 'recuperar' ? '<button type="button" class="acao leve" data-porta="entrar">Voltar</button>' : ''}</form>`;
  $('erro').textContent = mensagem;
}
function guardarRecuperacao(codigo) {
  $('app').className = 'fora';
  $('tela').innerHTML = `<div class="porta">${INICIAIS}<h1>Guarde este código</h1><p>Ele é o único jeito de voltar se você perder a senha ou o celular. Anote no papel ou num gerenciador de senhas. Ele não aparece de novo.</p><div class="codigo grande">${codigo}</div><button class="acao" data-x="guardei">Já guardei</button><p class="erro" id="erro" role="status"></p></div>`;
}

async function atualizar(forcar = false) {
  try {
    const d = await api('dados');
    dados = { ...d, diferenca: d.agora - Date.now() };
    aviso = '';
    lembrar(dados);
    if (!conferido) { conferido = true; conferirAparelho().catch(() => {}); }
  } catch (e) {
    if (e.status === 401) return porta('entrar');
    dados ??= lembrados();
    aviso = e.rede ? 'Sem internet. Mostrando os últimos dados recebidos.' : 'O servidor não respondeu. Mostrando os últimos dados recebidos.';
    if (!dados) { $('tela').innerHTML = '<div class="porta"><h1>Sem conexão</h1><p>Confira a internet e abra o app de novo.</p></div>'; return; }
  }
  // Em Avisos e Segurança há campos e códigos na tela: não redesenha por cima.
  if (forcar || !['avisos', 'seguranca'].includes(aba())) desenhar();
}

async function agir(botao, f) {
  botao.disabled = true;
  if ($('erro')) $('erro').textContent = '';
  try { await f(); } catch (e) {
    if (e.status === 401 && dados) return porta('entrar', 'Entre de novo para continuar.');
    if ($('erro')) { $('erro').textContent = e.message; $('erro').scrollIntoView({ block: 'nearest' }); }
  } finally { botao.disabled = false; }
}
const configurar = async (corpo) => {
  const r = await api('configurar', corpo);
  Object.assign(dados, { avisos: r.avisos, notifica: r.notifica, acessos: r.acessos });
  if (r.codigo) u.codigo = `${location.origin}/#ligar=${r.codigo}`;
  if (r.autorizacao) u.autorizacao = r.autorizacao;
  desenhar();
};
// ---------------------------------------------------------------- notificações deste aparelho
const temPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const inscricaoAtual = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
async function verAparelho() {
  if (!temPush) return iphone && !instalado ? 'instalar' : 'sem suporte';
  if (Notification.permission === 'denied') return 'bloqueado';
  return dados.notifica && await inscricaoAtual() ? 'ligado' : 'desligado';
}
async function ligarAvisos(testar) {
  // O pedido de permissão precisa vir direto do toque no botão.
  if (await Notification.requestPermission() !== 'granted') { u.aparelho = await verAparelho(); desenhar(); return; }
  const pm = (await navigator.serviceWorker.ready).pushManager;
  const nova = () => pm.subscribe({ userVisibleOnly: true, applicationServerKey: dados.chavePush });
  let i;
  try {
    i = await nova().catch(async () => { await (await pm.getSubscription())?.unsubscribe(); return nova(); });
  } catch { throw new Error('O celular não conseguiu ligar as notificações. Confira a internet e tente de novo.'); }
  const r = await api('configurar', { acao: 'ligarAparelho', inscricao: i.toJSON(), testar });
  dados.notifica = r.notifica;
  localStorage.setItem('notificar', '1');
  u.aparelho = await verAparelho();
  if (testar) desenhar();
}
async function desligarAvisos() {
  const i = await inscricaoAtual();
  await configurar({ acao: 'desligarAparelho' });
  await i?.unsubscribe();
  localStorage.removeItem('notificar');
  u.aparelho = await verAparelho();
  desenhar();
}
// Ao abrir: descobre se está ligado e, se o celular trocou a inscrição sozinho, liga de novo.
async function conferirAparelho() {
  u.aparelho = await verAparelho();
  if (u.aparelho === 'desligado' && localStorage.getItem('notificar') && Notification.permission === 'granted') await ligarAvisos(false).catch(() => {});
  if (aba() === 'avisos') desenhar();
}

const ACOES = {
  gerarLigacao: () => configurar({ acao: 'gerarLigacao' }),
  guardei: async () => { await atualizar(true); },
  encerrar: (b) => configurar({ acao: 'encerrar', id: b.dataset.i }),
  ligarAvisos: () => ligarAvisos(true),
  desligarAvisos,
  copiar: async () => {
    try { await navigator.clipboard.writeText(u.codigo); $('erro').textContent = 'Código copiado.'; } catch { $('erro').textContent = 'Não deu para copiar. Toque no código e segure para selecionar.'; }
  },
  remover: async (b) => {
    const i = Number(b.dataset.i);
    if (u.remover !== i) { u.remover = i; return desenhar(); }
    u.remover = null;
    await api('configurar', { acao: 'removerConta', conta: M.C[i].nome });
    u.nome = null;
    await atualizar(true);
  },
  sairDeTodos: async (b) => {
    if (!b.dataset.certeza) { b.dataset.certeza = '1'; b.textContent = 'Tirar todos os outros mesmo?'; return; }
    await configurar({ acao: 'sairDeTodos' });
    $('erro').textContent = 'Pronto. Só este aparelho continua com acesso.';
  },
  sair: async (b) => {
    if (!b.dataset.certeza && dados.acessos.length < 2) { b.dataset.certeza = '1'; b.textContent = 'Sair mesmo? Só volta com o código de recuperação'; return; }
    if (u.aparelho === 'ligado') await desligarAvisos();
    await api('sair', {});
    u.codigo = null;
    porta('entrar');
  },
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (e.target === $('ficha') || b?.id === 'fechar') return $('ficha').close();
  if (!b) return;
  const d = b.dataset;
  if (d.porta) porta(d.porta);
  else if (d.c) { u.nome = M.C[d.c]?.nome ?? null; desenhar(true); }
  else if (d.p) { u.per = Number(d.p); desenhar(); }
  else if (d.f) { u.filtro = d.f; desenhar(); }
  else if (d.t) location.hash = d.t;
  else if (d.s) { $('ficha').innerHTML = ficha(M, d.s[0] === 'a' ? M.antigos[d.s.slice(1)] : M.S[d.s]); $('ficha').showModal(); $('ficha').scrollTop = 0; }
  else if (d.x) agir(b, () => ACOES[d.x](b));
});
document.addEventListener('change', (e) => {
  const a = e.target.dataset.a;
  if (a) agir(e.target, () => configurar({ acao: 'avisos', avisos: { [a]: e.target.checked } })).then(() => { if ($(`a-${a}`)) $(`a-${a}`).checked = dados.avisos[a]; });
});
// Sem desenho para a espécie, ou sem internet: mostra a bola.
document.addEventListener('error', (e) => { const i = e.target; if (i.tagName === 'IMG' && !i.src.endsWith('/bola.png')) i.src = '/bola.png'; }, true);
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const b = e.target.querySelector('button.acao');
  if (e.target.id === 'porta') {
    if ($('senha2') && $('senha2').value !== $('senha').value) { $('erro').textContent = 'As senhas não são iguais.'; return; }
    const v = (i) => $(i)?.value;
    const qual = e.target.dataset.qual;
    agir(b, async () => {
      const r = await api(qual, { senha: v('senha'), codigo: codigoInicial ?? v('codigo')?.replace(/^.*criar=/, '').trim(), autorizacao: v('autorizacao'), recuperacao: v('recuperacao') });
      history.replaceState(null, '', '/');
      if (r.recuperacao) guardarRecuperacao(r.recuperacao); else await atualizar(true);
    });
  } else if (e.target.id === 'autorizar') agir(b, () => configurar({ acao: 'autorizar', senha: $('confirma').value }));
  else if (e.target.id === 'trocar') agir(b, async () => { await configurar({ acao: 'trocarSenha', senha: $('atual').value, nova: $('nova').value }); u.aparelho = await verAparelho(); desenhar(); $('erro').textContent = 'Senha trocada. Os outros aparelhos saíram.'; });
});
addEventListener('hashchange', () => { u.remover = null; u.codigo = null; u.autorizacao = null; desenhar(true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && dados) { toque = ultima = Date.now(); atualizar(); } });
// Atualiza a cada minuto enquanto alguém olha; parado há 15 minutos, espera o próximo toque.
let toque = Date.now();
let ultima = Date.now();
const renovar = () => { if (!document.hidden && dados && !$('ficha').open && Date.now() - toque < 900_000) { ultima = Date.now(); atualizar(); } };
for (const t of ['pointerdown', 'keydown', 'scroll']) document.addEventListener(t, () => { toque = Date.now(); if (toque - ultima > 90_000) renovar(); }, { passive: true, capture: true });
setInterval(renovar, 60_000);

navigator.serviceWorker?.register('/sw.js').catch(() => {});
navigator.serviceWorker?.addEventListener('message', (e) => { if (TELAS_DO_APP.includes(e.data?.aba)) location.hash = e.data.aba; });
if (location.hash.length > 20 && !codigoInicial) history.replaceState(null, '', '/'); // abriu o código de ligação por engano
try {
  const { temDono, logado } = await api('inicio');
  if (temDono && codigoInicial) history.replaceState(null, '', '/');
  if (logado) await atualizar(true); else porta(temDono ? 'entrar' : 'criar');
} catch (e) {
  if (e.rede) await atualizar(true); else porta('entrar', e.message);
}
