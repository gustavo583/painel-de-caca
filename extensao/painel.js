// PAINEL: a tela. Serve na página da extensão (Chrome) e dentro da janela do jogo (IdleDeck).
// montarPainel(raiz) desenha em "raiz" e devolve uma função que desliga o painel.
globalThis.montarPainel = (raiz) => {
'use strict';
const { avaliar, resumo, situacao, somaIvs } = PainelNucleo;
const folha = new CSSStyleSheet();
folha.replaceSync(PAINEL_CSS);
raiz.getRootNode().adoptedStyleSheets = [folha];

// Monta a tela com textContent, para um nome vindo do jogo nunca virar código.
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('aria-')) e.setAttribute(k, v);
    else e[k] = v;
  }
  e.append(...filhos.filter((f) => f != null));
  return e;
}

const partes = {};
const $ = (id) => partes[id];
const com = (id, e) => (partes[id] = e);
raiz.replaceChildren(el('div', { class: 'painel', lang: 'pt-BR' },
  el('header', {},
    el('div', {}, com('nick', el('h1', {}, 'Painel PokeIdle')), com('situacao', el('p', { class: 'situacao', hidden: true }))),
    com('contas', el('select', { 'aria-label': 'Conta', hidden: true }))),
  com('exemplo', el('p', { class: 'faixa', hidden: true }, 'Dados de exemplo, não são da sua conta. ', com('sairExemplo', el('button', { type: 'button' }, 'Ver a minha conta')))),
  com('conteudo', el('main')),
  el('footer', {},
    el('h2', {}, 'Celular'),
    com('ligacao', el('p')),
    com('codigo', el('input', { class: 'codigo', type: 'password', autocomplete: 'off', placeholder: 'Cole o código de ligação', 'aria-label': 'Código de ligação' })),
    com('ligar', el('button', { type: 'button' }, 'Ligar ao celular')),
    com('desligar', el('button', { type: 'button', hidden: true }, 'Desligar do celular')),
    el('h2', {}, 'Dados'),
    el('p', {}, 'O painel só lê o jogo. Os dados ficam neste PC e, se você ligar o celular, um resumo vai para o seu app.'),
    com('diagnostico', el('button', { type: 'button' }, 'Copiar diagnóstico')),
    com('apagar', el('button', { type: 'button' }, 'Apagar dados do painel')),
    com('aviso', el('p', { class: 'aviso', role: 'status' })),
    com('manual', el('textarea', { class: 'manual', readOnly: true, hidden: true, 'aria-label': 'Texto do diagnóstico' })))));

const inteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const curto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const n = (v) => (v == null ? '-' : Math.abs(v) >= 100_000 ? curto.format(v) : inteiro.format(v));
const nota = (v) => (v == null ? 'aguardando' : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }));

let dados = { contas: {}, vendas: [], formatos: {}, ligacao: null };
let modoExemplo = false;
let escolhida = null;
let periodo = 1;

function quando(ms) {
  const d = new Date(ms);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? hora : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hora}`;
}

function cartaoShiny(p, rotulo) {
  const total = somaIvs(p.ivs);
  const v = avaliar(p, dados.vendas);
  const nomes = [['hp', 'HP'], ['atk', 'Atq'], ['def', 'Def'], ['spAtk', 'AtE'], ['spDef', 'DfE'], ['speed', 'Vel']];
  return el('article', { class: 'shiny' },
    el('div', { class: 'topo' }, el('h3', {}, p.nome ?? `Espécie ${p.especie}`), el('span', {}, rotulo)),
    el('p', { class: 'dados' }, `Nível ${n(p.nivel)}, P${p.potencia ?? '?'}, nota ${nota(p.nota)}, IV ${total ?? '?'} de 192`),
    p.ivs && el('ul', { class: 'ivs' }, ...nomes.map(([k, rot]) => el('li', {},
      el('span', {}, rot), el('meter', { min: 0, max: 32, value: p.ivs[k] ?? 0, 'aria-label': rot }), String(p.ivs[k] ?? '?')))),
    el('div', { class: 'valor' }, ...(v
      ? [el('b', {}, `Cerca de ${n(v.valor)} gemas`),
        el('p', {}, `Você receberia ${n(v.liquido)} depois da comissão. Confiança ${v.confianca}: ${v.vendas} ${v.vendas === 1 ? 'venda' : 'vendas'}, de ${n(v.menor)} a ${n(v.maior)}.`)]
      : [el('p', {}, 'Valor: ainda sem vendas para comparar. Abra a tabela de preços do Mercado no jogo, com o filtro de shiny, e o painel aprende com o que aparecer lá.')])));
}

function telaInicio() {
  return el('section', { class: 'inicio' },
    el('h3', {}, 'Esperando o jogo'),
    el('ol', {}, el('li', {}, 'Abra o PokeIdle neste mesmo navegador ou app.'), el('li', {}, 'Se já estava aberto, recarregue a página do jogo.'), el('li', {}, 'Volte aqui: os números aparecem sozinhos.')),
    el('button', { type: 'button', onclick: () => trocarExemplo(true) }, 'Ver o painel com dados de exemplo'));
}

function telaConta(c, agora) {
  const r = resumo(c, periodo, agora);
  const botoes = el('div', { class: 'periodos' }, ...[[1, 'Hoje'], [7, '7 dias'], [0, 'Tudo']].map(([d, rot]) =>
    el('button', { type: 'button', 'aria-pressed': String(periodo === d), onclick: () => { periodo = d; desenhar(); } }, rot)));

  const pegos = el('i', { class: 'pegos' });
  const fora = el('i', { class: 'fora' });
  pegos.style.flexGrow = r.pegos;
  fora.style.flexGrow = r.escaparam;
  const placar = el('section', { class: 'placar' },
    el('div', { class: 'vistos' }, el('b', {}, n(r.vistos)), r.vistos === 1 ? 'shiny visto' : 'shinys vistos'),
    el('div', { class: 'barra', 'aria-hidden': 'true' }, ...(r.vistos ? [r.pegos ? pegos : null, r.escaparam ? fora : null].filter(Boolean) : [el('i')])),
    el('div', { class: 'legenda' }, el('span', { class: 'v' }, `${n(r.pegos)} ${r.pegos === 1 ? 'capturado' : 'capturados'}`), el('span', { class: 'c' }, `${n(r.escaparam)} ${r.escaparam === 1 ? 'escapou' : 'escaparam'}`)));

  const t = c.totais;
  const a = c.inicial?.abates;
  const linhas = [['Abates', r.abates], ['Capturas', r.capturas], ['XP ganho', r.xp], ['Coins ganhas', r.ouro], ['Desmaios', r.desmaios], ['Bosses', r.bosses],
    ['Nível do treinador', c.jogador.level], ['Saldo de gemas', c.jogador.orbs],
    ...(a == null ? [] : a >= 300_000 ? [['Ao2 e TM', 'Já é TM']] : [['Falta para o Ao2', a >= 150_000 ? 'Já é Ao2' : 150_000 - a], ['Falta para o TM', 300_000 - a]]),
    ...(t ? [['Abates da conta, total', t.abates], ['Capturas da conta, total', t.capturas], ['Shinys vistos, total', t.vistos], ['Shinys capturados, total', t.pegos]] : [])];
  const numeros = el('dl', { class: 'numeros' }, ...linhas.map(([rot, v]) => el('div', {}, el('dt', {}, rot), el('dd', {}, typeof v === 'string' ? v : n(v)))));

  const lista = (itens, vazio) => (itens.length ? el('ul', { class: 'lista' }, ...itens.map(([a, b]) => el('li', {}, el('span', {}, a), el('span', {}, b)))) : el('p', { class: 'vazio' }, vazio));
  const meus = Object.values(c.colecao).map((p) => ({ p, h: c.shinys.find((s) => s.pego && s.pokemon.id === p.id) }))
    .sort((a, b) => (b.h?.quando ?? 0) - (a.h?.quando ?? 0));
  const drops = Object.entries(c.drops).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([nome, q]) => [nome, `${n(q)}x`]);

  return [botoes, placar, numeros,
    el('h2', {}, `Meus shinys (${meus.length})`),
    ...(meus.length ? meus.slice(0, 30).map(({ p, h }) => cartaoShiny(p, h ? quando(h.quando) : 'já tinha')) : [el('p', { class: 'vazio' }, 'Nenhum shiny na conta ainda.')]),
    el('h2', {}, 'O que aconteceu'),
    lista(c.atividade.slice(0, 20).map((a) => [a.texto, quando(a.quando)]), 'Shinys, bosses e subidas de nível aparecem aqui.'),
    el('h2', {}, 'Drops desde a instalação'),
    lista(drops, 'Nenhum drop ainda.')];
}

function desenhar() {
  const agora = Date.now();
  const nomes = Object.keys(dados.contas).sort((a, b) => dados.contas[b].ultimaMsg - dados.contas[a].ultimaMsg);
  if (!nomes.includes(escolhida)) escolhida = nomes[0] ?? null;
  const c = dados.contas[escolhida];
  $('contas').hidden = nomes.length < 2;
  if ([...$('contas').options].map((o) => o.value).sort().join('\n') !== [...nomes].sort().join('\n')) $('contas').replaceChildren(...nomes.map((x) => el('option', { value: x }, x)));
  if (escolhida) $('contas').value = escolhida;
  $('nick').textContent = escolhida ?? 'Painel PokeIdle';
  const s = c && situacao(c, agora);
  $('situacao').hidden = !c;
  $('situacao').className = `situacao${s === 'caçando' ? ' ok' : ''}`;
  $('situacao').textContent = { 'caçando': 'Caçando agora', parado: 'Jogo aberto, mas sem batalha', 'sem sinal': c && `Sem sinal do jogo desde ${quando(c.ultimaMsg)}` }[s] ?? '';
  $('conteudo').replaceChildren(...(c ? telaConta(c, agora) : [telaInicio()]));
}

$('contas').addEventListener('change', (e) => { escolhida = e.target.value; desenhar(); });
$('sairExemplo').addEventListener('click', () => trocarExemplo(false));

$('diagnostico').addEventListener('click', async () => {
  const texto = JSON.stringify({ painel: chrome.runtime.getManifest().version, vendasGuardadas: dados.vendas.length, formatos: dados.formatos }, null, 1);
  $('manual').hidden = true;
  try {
    await navigator.clipboard.writeText(texto);
    $('aviso').textContent = 'Copiado. Ele traz só os nomes dos campos do jogo, sem os seus valores.';
  } catch {
    $('manual').hidden = false;
    $('manual').value = texto;
    $('manual').select();
    $('aviso').textContent = 'Não deu para copiar sozinho. O texto está selecionado abaixo: aperte Ctrl+C.';
  }
});

function mostrarLigacao() {
  const l = dados.ligacao;
  $('codigo').hidden = $('ligar').hidden = Boolean(l);
  $('desligar').hidden = !l;
  $('ligacao').textContent = !l ? 'Ainda não está ligado. O código fica no app, em Avisos.'
    : l.falha ?? (l.enviado ? `Ligado. Último envio às ${quando(l.enviado)}.` : 'Ligado. Esperando o jogo para o primeiro envio.');
}
$('ligar').addEventListener('click', async () => {
  const { falha } = await chrome.runtime.sendMessage({ op: 'ligar', codigo: $('codigo').value });
  if (!falha) $('codigo').value = '';
  $('aviso').textContent = falha ?? 'Ligado ao celular.';
  atualizar();
});
$('desligar').addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ op: 'desligar' });
  $('aviso').textContent = 'Desligado. Nada mais será enviado.';
  atualizar();
});

let confirmar = null;
$('apagar').addEventListener('click', async () => {
  if (modoExemplo) { $('aviso').textContent = 'Isto é só o exemplo. Não há dados para apagar.'; return; }
  if (!confirmar) {
    $('apagar').textContent = 'Apagar tudo? Clique de novo';
    confirmar = setTimeout(() => { confirmar = null; $('apagar').textContent = 'Apagar dados do painel'; }, 5000);
    return;
  }
  clearTimeout(confirmar);
  confirmar = null;
  $('apagar').textContent = 'Apagar dados do painel';
  await chrome.runtime.sendMessage({ op: 'apagar' });
  $('aviso').textContent = 'Dados do painel apagados. Nada mudou no jogo.';
  atualizar();
});

function trocarExemplo(ligar) {
  modoExemplo = ligar;
  $('exemplo').hidden = !ligar;
  if (ligar) { dados = painelExemplo(Date.now()); desenhar(); } else atualizar();
}

let anterior = '';
async function atualizar() {
  if (modoExemplo) return;
  let novos;
  try {
    novos = await chrome.runtime.sendMessage({ op: 'ler' });
  } catch {
    $('aviso').textContent = 'O painel foi atualizado. Recarregue esta página para continuar.';
    return;
  }
  if (modoExemplo || !novos) return;
  dados = novos;
  mostrarLigacao();
  // Só redesenha quando algo mudou (ou a cada minuto, por causa dos horários), para não perder o foco.
  const agora = JSON.stringify([novos.contas, novos.vendas.length, Math.floor(Date.now() / 60_000)]);
  if (agora !== anterior || !$('conteudo').childElementCount) { anterior = agora; desenhar(); }
}

const relogio = setInterval(atualizar, 5000);
atualizar();
return () => clearInterval(relogio);
};
