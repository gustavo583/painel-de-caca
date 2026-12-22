// TELAS: transforma os dados em HTML. Tudo que vem do jogo passa por esc() antes de entrar na página.
import { ESPECIES } from './especies.js';
const DIA = 86_400_000;
export const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const f = (x) => (x == null || Number.isNaN(Number(x)) ? '-' : Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
const k = (x) => (Math.abs(x) < 1e5 ? f(Math.round(x)) : Number(x).toLocaleString('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }));
const pl = (n, um, varios) => `${f(n)} ${n === 1 ? um : varios}`;
const liq = (v) => Math.floor(v * 0.85);
const chaveDia = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const diasAtras = (d, agora) => { const x = new Date(agora); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - d); return x; };
const curta = (d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const quando = (ms, agora) => `${chaveDia(ms) === chaveDia(agora) ? 'hoje' : chaveDia(ms) === chaveDia(diasAtras(1, agora)) ? 'ontem' : curta(ms)} às ${hora(ms)}`;
const ha = (ms) => (ms < 90_000 ? 'agora mesmo' : ms < 5_400_000 ? `há ${Math.round(ms / 60_000)} min` : ms < 2 * DIA ? `há ${Math.round(ms / 3_600_000)} h` : `há ${Math.round(ms / DIA)} dias`);

const ESTRELA = '<path d="M12 1.5 14.8 9.2 22.5 12 14.8 14.8 12 22.5 9.2 14.8 1.5 12 9.2 9.2Z"/>';
const E = (fora) => `<svg class="est ${fora ? 'fora' : ''}" viewBox="0 0 24 24" aria-hidden="true">${ESTRELA}</svg>`;

// Acha o desenho pelo número da espécie ou, se for forma especial ou só houver o nome, pelo nome.
function numeroDex(especie, nome) {
  if (especie >= 1 && especie <= 1025) return Math.floor(especie);
  const partes = String(nome ?? '').toLowerCase().replace('♀', ' f').replace('♂', ' m').normalize('NFD').replace(/[^a-z0-9\s-]/g, '').split(/[\s-]+/).filter(Boolean);
  for (let n = partes.length; n; n--) for (let i = partes.length - n; i >= 0; i--) {
    const x = partes.slice(i, i + n).join('');
    if (Object.hasOwn(ESPECIES, x)) return ESPECIES[x];
  }
  return null;
}
const img = (especie, nome, shiny, classe = '') => { const n = numeroDex(especie, nome); return `<img class="poke ${n ? classe : `${classe} semfoto`}" src="${n ? `/p/${shiny ? 's' : 'n'}/${n}.png` : '/bola.png'}" alt="" width="96" height="96">`; };
const imgShiny = (s, classe = '') => img(s.p?.especie, s.p?.nome ?? s.nome, true, `${classe} ${s.pego ? '' : 'fugiu'}`);
export const INICIAIS = `<div class="iniciais" aria-hidden="true">${[1, 4, 7].map((n) => img(n)).join('')}</div>`;

// O campo de caça, em quadradinhos como o mapa do jogo.
const CAMPO = (() => {
  let sorte = 7;
  const s = (n) => (sorte = (sorte * 48271) % 2147483647) % n;
  const q = (x, y, l, a, c) => `<path fill="${c}" d="M${x} ${y}h${l}v${a}h-${l}z"/>`;
  let d = '';
  for (let i = 0; i < 230; i++) d += q(s(120), 22 + s(58), 1 + s(3), 1, ['#6d9a3c', '#4d7a2c', '#7fae48'][s(3)]);
  for (let i = 0; i < 9; i++) { const x = s(116), y = 30 + s(46); d += q(x, y, 1, 2, '#3f6a26') + q(x + 2, y - 1, 1, 3, '#3f6a26') + q(x + 4, y, 1, 2, '#3f6a26'); }
  for (let i = 0; i < 6; i++) { const x = s(116), y = 34 + s(44), c = ['#ffe07a', '#e77ad2', '#fff6ef'][i % 3]; d += q(x, y - 1, 3, 1, c) + q(x + 1, y - 2, 1, 3, c); }
  for (let i = 0; i < 13; i++) { const x = i * 10 - 5 + s(4), y = 9 + s(5); d += q(x, y, 12, 14, '#25502a') + q(x + 1, y - 2, 9, 5, '#2f6433') + q(x + 2, y - 3, 5, 3, '#428044') + q(x + 7, y + 4, 3, 2, '#3a7440') + q(x + 2, y + 6, 3, 2, '#3a7440'); }
  return `<svg class="mapa" viewBox="0 0 120 80" preserveAspectRatio="xMidYMax slice" shape-rendering="crispEdges" aria-hidden="true"><path fill="#1b3a24" d="M0 0h120v22H0z"/><path fill="#5f8c36" d="M0 20h120v60H0z"/>${d}</svg>`;
})();

// Ao2 e TM: os marcos que o jogo dá pelos abates do Pokémon inicial.
const AO2 = 150_000;
const TM = 300_000;
function marcos(c) {
  const n = c.inicial?.abates;
  if (n == null) return `<p class="s">${c.totais ? 'O jogo ainda não informou o inicial desta conta.' : 'O contador do Ao2 e do TM aparece com a versão nova da extensão.'}</p>`;
  if (n >= TM) return '<p class="feito tm"><b>TM</b>Esta conta já é TM</p>';
  const falta = (nome, alvo) => `<p><b class="n">${f(alvo - n)}</b> abates para o ${nome}</p>`;
  return `<div class="marcos">${n >= AO2 ? '<p class="feito"><b>Ao2</b>Esta conta já é Ao2</p>' : ''}<div class="faltam">${n < AO2 ? falta('Ao2', AO2) : ''}${falta('TM', TM)}</div>
<div class="trilha" role="img" aria-label="${f(n)} de ${f(TM)} abates do inicial"><i style="width:${n / TM * 100}%"></i><span class="${n >= AO2 ? 'ok' : ''}" style="left:50%">Ao2</span><span style="left:100%">TM</span></div><small>${f(n)} abates feitos pelo inicial${c.inicial.nome ? `, ${esc(c.inicial.nome)}` : ''}</small></div>`;
}

// Junta as contas num formato só para as telas.
export function preparar(d, agora) {
  const C = Object.entries(d.contas).map(([nome, c]) => {
    const recebeu = agora - c.recebido < 5 * 60_000;
    return { nome, ...c, jogador: c.jogador ?? {}, dias: c.dias ?? {}, colecao: c.colecao ?? [], atividade: c.atividade ?? [], estado: recebeu ? c.situacao : 'sem sinal' };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const S = C.flatMap((c, i) => (c.shinys ?? []).map((s) => {
    // A coleção tem o valor e o nível mais novos do mesmo Pokémon.
    const p = s.pokemon && (c.colecao.find((x) => x.id === s.pokemon.id) ?? s.pokemon);
    return { ...s, c: i, p };
  })).sort((a, b) => b.quando - a.quando);
  const antigos = C.flatMap((c, i) => c.colecao.filter((p) => !(c.shinys ?? []).some((s) => s.pokemon?.id === p.id)).map((p) => ({ c: i, p, nome: p.nome, pego: true })));
  return { C, S, antigos, agora };
}

const CAMPOS = ['abates', 'capturas', 'vistos', 'pegos', 'xp', 'ouro', 'desmaios', 'bosses', 'ativoMs'];
function periodo(M, i, dias) {
  const corte = chaveDia(diasAtras(dias - 1, M.agora));
  const r = Object.fromEntries(CAMPOS.map((x) => [x, 0]));
  r.drops = {};
  for (const [dia, v] of Object.entries(M.C[i].dias)) {
    if (dia < corte) continue;
    for (const x of CAMPOS) r[x] += Number(v[x]) || 0;
    for (const [nome, q] of Object.entries(v.drops ?? {})) r.drops[nome] = (r.drops[nome] ?? 0) + Number(q);
  }
  const inicio = new Date(diasAtras(dias - 1, M.agora)).setHours(0, 0, 0, 0);
  const pegos = M.S.filter((s) => s.c === i && s.pego && s.quando >= inicio);
  r.gemas = pegos.reduce((a, s) => a + (s.p?.valor?.valor ?? 0), 0);
  r.semValor = pegos.filter((s) => !s.p?.valor).length;
  r.possivel = M.agora - Math.max(inicio, M.C[i].desde ?? inicio);
  return r;
}
const somar = (L) => L.reduce((a, r) => { for (const [x, v] of Object.entries(r)) if (typeof v === 'number') a[x] = (a[x] ?? 0) + v; return a; }, {});

const nums = (L) => `<dl class="nums">${L.map(([a, b]) => `<div><dt>${a}</dt><dd class="n">${b}</dd></div>`).join('')}</dl>`;
const gema = (valor, sem, texto) => !valor && sem ? `<div class="gema"><div><b class="n">?</b><p>${texto}</p></div><p>${pl(sem, 'shiny', 'shinys')}<br>sem valor ainda</p></div>` : `<div class="gema"><div><b class="n">${f(valor)}</b><p>${texto}</p></div><p>${f(liq(valor))} depois<br>da comissão${sem ? `<br>${sem} sem valor ainda` : ''}</p></div>`;
const escolhidas = (M, u) => (u.conta < 0 ? M.C.map((_, i) => i) : [u.conta]);
const visivel = (M, u, s) => u.conta < 0 || s.c === u.conta;

function item(M, u, s, id) {
  const p = s.p;
  const dono = u.conta < 0 ? `${esc(M.C[s.c].nome)}, ` : '';
  const nivel = p?.nivel ?? s.nivel;
  const detalhe = s.pego ? `nível ${f(nivel)}, P${f(p?.potencia)}, nota ${p?.nota == null ? 'a caminho' : f(p.nota)}` : `${nivel ? `nível ${f(nivel)}, ` : ''}escapou`;
  const v = p?.valor?.valor;
  const hora = s.antes ? `${chaveDia(s.quando) === chaveDia(M.agora) ? 'hoje' : curta(s.quando)}, sem hora` : s.quando ? quando(s.quando, M.agora) : 'já tinha';
  return `<li><button class="linha" data-s="${id}">${imgShiny(s)}<div><h3>${esc(s.nome ?? 'Shiny')}</h3><small>${dono}${detalhe}</small></div><p class="v">${v ? `${f(v)} gemas` : ''}<small>${hora}</small></p></button></li>`;
}

const ESTADO = { 'caçando': 'Caçando agora', parado: 'Aberta, mas sem batalha', 'sem sinal': 'Sem sinal' };
const bem = (c) => c.estado === 'caçando';

const esperando = `<div class="p"><h1>Esperando a primeira conta</h1><p style="margin-top:12px">Falta ligar a extensão do PC a este app.</p><ol><li>Aqui no app, abra <b>Avisos</b> e gere o código de ligação.</li><li>No PC, clique no ícone da extensão, em cima do jogo, para abrir o painel.</li><li>Cole o código em <b>Celular</b> e toque em <b>Ligar ao celular</b>.</li><li>Repita em cada conta.</li></ol><button class="acao" data-t="avisos">Pegar o código</button></div>`;

// Os números que o próprio jogo mostra: o perfil (desde sempre) e a sessão aberta agora.
function doJogo(M, q) {
  const T = q.map((i) => M.C[i].totais).filter(Boolean);
  const s = q.length === 1 && M.C[q[0]].sessao;
  if (!T.length) return '';
  const t = somar(T);
  const falta = q.length - T.length;
  return `<h2>Desde sempre</h2><p class="s">Os mesmos totais do seu perfil no jogo.${falta ? ` Falta ${pl(falta, 'conta', 'contas')} com a versão nova da extensão.` : ''}</p>${nums([['Abates', f(t.abates)], ['Capturas', f(t.capturas)], ['Shinys vistos', f(t.vistos)], ['Shinys capturados', f(t.pegos)]])}
${s ? `<h2>Sessão no jogo</h2><p class="s">Igual ao painel de sessão do jogo, com ${f(Math.round((M.agora - s.inicio) / 3_600_000 * 10) / 10)} horas. Volta a zero quando você reinicia lá.</p>${nums([['Abates', f(s.abates)], ['Capturas', f(s.capturas)], ['Shinys vistos', f(s.vistos)], ['Shinys capturados', f(s.pegos)], ['XP ganho', k(s.xp)], ['Coins ganhas', k(s.ouro)]])}` : ''}`;
}
// Avisa quando o período pedido começa antes do que o painel conhece.
function parcial(M, q, inicio) {
  const comeco = (i) => { const c = M.C[i]; return c.aoVivo && inicio > new Date(c.desde).setHours(0, 0, 0, 0) ? c.aoVivo : c.desde; };
  const tarde = q.filter((i) => comeco(i) > inicio + 60_000);
  if (!tarde.length) return '';
  const nomes = q.length > 1 ? `${tarde.map((i) => esc(M.C[i].nome)).join(', ')}: ` : '';
  return `<p class="s" style="margin-top:10px">${nomes}contando desde ${quando(Math.max(...tarde.map(comeco)), M.agora)}. O que veio antes está nos totais do jogo, logo abaixo.</p>`;
}

export const TELAS = {
  agora(M, u) {
    if (!M.C.length) return esperando;
    const q = escolhidas(M, u);
    const inicio = new Date(diasAtras(6, M.agora)).setHours(0, 0, 0, 0);
    const V = M.S.map((s, i) => [s, i]).filter(([s]) => visivel(M, u, s) && s.quando >= inicio);
    const pegos = V.filter(([s]) => s.pego).length;
    const guardados = q.flatMap((i) => M.C[i].colecao);
    const total = guardados.reduce((a, p) => a + (p.valor?.valor ?? 0), 0);
    const ruins = q.filter((i) => !bem(M.C[i]));
    const c = M.C[u.conta];
    const estado = c ? ESTADO[c.estado] : ruins.length ? `${M.C.length - ruins.length} de ${M.C.length} contas caçando` : pl(M.C.length, 'conta caçando', 'contas caçando');
    const ultimo = Math.max(...q.map((i) => M.C[i].recebido));
    const semana = [6, 5, 4, 3, 2, 1, 0].map((d) => {
      const dia = diasAtras(d, M.agora);
      const L = V.filter(([s]) => chaveDia(s.quando) === chaveDia(dia));
      const mais = L.length > 3 ? `<b class="mais">+${L.length - 2}</b>` : '';
      return `<div>${mais}${L.slice(0, mais ? 2 : 3).map(([s, i]) => `<button data-s="${i}" aria-label="${esc(s.nome ?? 'Shiny')}, ${s.pego ? 'capturado' : 'escapou'}, ${s.antes ? 'sem hora registrada' : quando(s.quando, M.agora)}">${imgShiny(s)}</button>`).join('')}<span>${d ? dia.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '') : 'hoje'}</span></div>`;
    }).join('');
    const hoje = periodo(M, u.conta < 0 ? 0 : u.conta, 1);
    const status = (x) => (bem(x) ? `Nível ${f(x.jogador.level)}, caçando` : `${ESTADO[x.estado]}, última batalha ${x.ultimaBatalha ? ha(M.agora - x.ultimaBatalha) : 'desconhecida'}`);
    const contas = `<h2>Suas contas</h2><ul class="cartoes">${M.C.map((x, i) => `<li class="quadro"><button class="linha" data-c="${i}">${img(x.inicial?.especie, x.inicial?.nome, x.inicial?.shiny)}<div><h3>${esc(x.nome)}</h3><small><i class="bola ${bem(x) ? '' : 'off'}"></i>${status(x)}</small></div><p class="v"><b class="n">${k(periodo(M, i, 1).abates)}</b><small>abates hoje</small></p></button>${marcos(x)}</li>`).join('')}</ul>`;
    const uma = c && `<h2>Ao2 e TM</h2><div class="quadro">${marcos(c)}</div><h2>Hoje</h2>${nums([['Abates hoje', k(hoje.abates)], ['Abates por hora', hoje.ativoMs > 600_000 ? f(Math.round(hoje.abates / (hoje.ativoMs / 3_600_000))) : '-'], ['Nível', f(c.jogador.level)], ['Saldo de gemas', f(c.jogador.orbs)], ...(c.totais ? [['Abates, desde sempre', f(c.totais.abates)], ['Shinys vistos, desde sempre', f(c.totais.vistos)]] : [])])}<button class="acao" data-t="relatorio">Ver relatório de ${esc(c.nome)}</button>`;
    const time = q.map((i) => { const x = M.C[i]; return `<button class="${bem(x) ? '' : 'dorme'}" ${c ? 'disabled' : `data-c="${i}"`} aria-label="${esc(x.nome)}: ${status(x)}"><span>${esc(x.nome)}</span>${img(x.inicial?.especie, x.inicial?.nome, x.inicial?.shiny)}</button>`; }).join('');
    return `<section class="cena ${ruins.length ? 'parou' : ''} ${c ? 'so' : ''}">${CAMPO}<div class="topo"><span><i></i>${estado}</span><span>${ruins.length && !c ? `Confira ${esc(M.C[ruins[0]].nome)} no PC` : `Atualizado ${ha(M.agora - ultimo)}`}</span></div><div class="time">${time}</div></section>
<div class="p"><div class="placar"><b class="n">${V.length}</b><p>${V.length === 1 ? 'shiny visto' : 'shinys vistos'} em 7 dias<span class="leg"><span>${E(0)}${pl(pegos, 'capturado', 'capturados')}</span><span>${E(1)}${pl(V.length - pegos, 'escapou', 'escaparam')}</span></span></p></div><div class="semana">${semana}</div>${uma ?? contas}${gema(total, guardados.filter((p) => !p.valor).length, 'gemas em shinys guardados')}</div>`;
  },

  shinys(M, u) {
    if (!M.C.length) return esperando;
    const L = M.S.map((s, i) => [s, i]).filter(([s]) => visivel(M, u, s) && (u.filtro === 'todos' || (u.filtro === 'pegos') === s.pego));
    const A = u.filtro === 'fora' ? [] : M.antigos.map((s, i) => [s, `a${i}`]).filter(([s]) => visivel(M, u, s));
    return `<div class="p"><h1>Shinys</h1><div class="filtro">${[['todos', 'Todos'], ['pegos', 'Capturados'], ['fora', 'Escaparam']].map(([a, b]) => `<button data-f="${a}" aria-pressed="${u.filtro === a}">${b}</button>`).join('')}</div>
${L.length ? `<ul>${L.map(([s, i]) => item(M, u, s, i)).join('')}</ul>` : '<p class="nota">Nenhum shiny novo aqui ainda.</p>'}${A.length ? `<h2>Já estavam na conta</h2><ul>${A.map(([s, i]) => item(M, u, s, i)).join('')}</ul>` : ''}</div>`;
  },

  relatorio(M, u) {
    if (!M.C.length) return esperando;
    const q = escolhidas(M, u);
    const R = M.C.map((_, i) => periodo(M, i, u.per));
    const r = somar(q.map((i) => R[i]));
    const N = u.per === 1 ? 7 : u.per;
    const dias = Array.from({ length: N }, (_, j) => { const d = chaveDia(diasAtras(N - 1 - j, M.agora)); return q.reduce((a, i) => a + (Number(M.C[i].dias[d]?.abates) || 0), 0); });
    const maior = Math.max(...dias, 1);
    const comp = (titulo, campo, fm) => { const m = Math.max(...R.map((x) => x[campo]), 1); return `<h2>${titulo}</h2>${M.C.map((c, i) => [c, i, R[i][campo]]).sort((a, b) => b[2] - a[2]).map(([c, i, v]) => `<button class="comp" data-c="${i}"><div><span>${esc(c.nome)}</span><span>${fm(v)}</span></div><div class="trilho"><i style="width:${v / m * 100}%"></i></div></button>`).join('')}`; };
    const horas = r.ativoMs / 3_600_000;
    const porHora = (v) => (horas > 1 / 6 ? k(v / horas) : '-');
    const c = M.C[u.conta];
    const inicio = new Date(diasAtras(u.per - 1, M.agora)).setHours(0, 0, 0, 0);
    const lista = c ? M.S.map((s, i) => [s, i]).filter(([s]) => s.c === u.conta && s.quando >= inicio) : [];
    const drops = c ? Object.entries(R[u.conta].drops).sort((a, b) => b[1] - a[1]).slice(0, 25) : [];
    return `<div class="p"><h1>${c ? `Relatório de ${esc(c.nome)}` : M.C.length === 1 ? 'Relatório geral' : `Relatório das ${M.C.length} contas`}</h1><div class="filtro">${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']].map(([a, b]) => `<button data-p="${a}" aria-pressed="${u.per === a}">${b}</button>`).join('')}</div>
${nums([['Shinys vistos', f(r.vistos)], ['Capturados', f(r.pegos)], ['Abates', k(r.abates)], ['Capturas', k(r.capturas)], ['XP ganho', k(r.xp)], ['Coins ganhas', k(r.ouro)], ['Bosses', f(r.bosses)], ['Desmaios', f(r.desmaios)]])}${parcial(M, q, inicio)}${gema(r.gemas, r.semValor, 'gemas em shinys capturados')}${c ? `<h2>Ao2 e TM</h2><div class="quadro">${marcos(c)}</div>` : ''}${doJogo(M, q)}
<h2>Abates por dia</h2><div class="horas" role="img" aria-label="Abates por dia nos últimos ${N} dias, o maior com ${f(maior)}">${dias.map((h) => `<i style="height:${h / maior * 100}%"></i>`).join('')}</div><div class="eixo"><small>há ${N - 1} dias</small><small>hoje até agora: ${k(dias.at(-1))}</small></div>
${c ? `<h2>Ritmo</h2>${nums([['Tempo caçando', r.possivel > 600_000 ? `${Math.min(100, Math.round(r.ativoMs / r.possivel * 100))}%` : '-'], ['Abates por hora', porHora(r.abates)], ['XP por hora', porHora(r.xp)], ['Coins por hora', porHora(r.ouro)], ['Capturas a cada 100 abates', r.abates ? f(+(r.capturas / r.abates * 100).toFixed(1)) : '-'], ['Nível', f(c.jogador.level)]])}
<h2>Shinys no período</h2>${lista.length ? `<ul>${lista.map(([s, i]) => item(M, u, s, i)).join('')}</ul>` : '<p class="s">Nenhum shiny visto neste período.</p>'}
<h2>Drops no período</h2>${drops.length ? `<ul>${drops.map(([a, b]) => `<li class="linha"><div>${esc(a)}</div><b>${f(b)}x</b></li>`).join('')}</ul>` : '<p class="s">Nenhum drop neste período.</p>'}
<h2>Últimos acontecimentos</h2>${c.atividade.length ? `<ul>${c.atividade.slice(0, 15).map((a) => `<li class="linha"><div>${esc(a.texto)}</div><small>${quando(a.quando, M.agora)}</small></li>`).join('')}</ul>` : '<p class="s">Nada ainda.</p>'}`
      : comp('XP por conta', 'xp', k) + comp('Coins por conta', 'ouro', k) + comp('Abates por conta', 'abates', k) + comp('Gemas em shinys por conta', 'gemas', f)}</div>`;
  },

  avisos(M, u, d) {
    const T = { capturado: ['Shiny capturado', 'Com IVs, nota e valor em gemas'], escapou: ['Shiny escapou', 'Nome e nível de quem fugiu'], parou: ['Uma conta parou', 'Diz qual ficou sem batalha ou sem sinal'], boss: ['Boss derrotado', 'Um aviso por boss'], resumo: ['Relatório do dia', 'Todas as contas juntas, depois das 21:00'] };
    const N = {
      ligado: '<p class="s">Ligadas neste aparelho.</p><button class="acao leve" data-x="desligarAvisos">Desligar neste aparelho</button>',
      desligado: '<p class="s">Ligue para receber os avisos mesmo com o app fechado.</p><button class="acao" data-x="ligarAvisos">Ligar notificações</button>',
      bloqueado: '<p class="s">As notificações estão bloqueadas. Abra os ajustes do celular, procure este app e permita as notificações.</p>',
      instalar: '<p class="s">Para receber avisos, instale o app primeiro:</p><ol><li>No Safari, toque em <b>Compartilhar</b>.</li><li>Escolha <b>Adicionar à Tela de Início</b>.</li><li>Abra o app pelo ícone novo e volte aqui.</li></ol>',
      'sem suporte': '<p class="s">Este navegador não tem notificações. No Android, use o Chrome. No iPhone, é preciso o iOS 16.4 ou mais novo.</p>',
    };
    return `<div class="p"><h1>Avisos</h1><p class="s" style="margin:8px 0 14px">O que o app avisa no seu celular.</p>${N[u.aparelho] ?? ''}<h2>Avisar quando</h2>${Object.entries(T).map(([a, [b, c]]) => `<label class="linha" for="a-${a}"><div><h3>${b}</h3><small>${c}</small></div><input type="checkbox" id="a-${a}" data-a="${a}" ${d.avisos[a] ? 'checked' : ''}></label>`).join('')}
<h2>Ligar as contas do PC</h2><p class="s">Gere um código e cole no painel de cada conta, no PC. Ele só deixa enviar dados: não abre este app nem mexe no jogo.</p>${u.codigo ? `<div class="codigo" id="codigo">${esc(u.codigo)}</div><p class="s">Vale por 15 minutos, para até 4 contas.</p><button class="acao" data-x="copiar">Copiar código</button>` : '<button class="acao" data-x="gerarLigacao">Gerar código</button>'}
${M.C.length ? `<h2>Contas ligadas</h2><ul>${M.C.map((c, i) => `<li class="linha"><div><h3>${esc(c.nome)}</h3><small>Último envio ${ha(M.agora - c.recebido)}</small></div><button class="s" data-x="remover" data-i="${i}" style="min-height:44px">${u.remover === i ? 'Apagar mesmo?' : 'Remover'}</button></li>`).join('')}</ul>` : ''}
<p class="erro" id="erro" role="status"></p><h2>Segurança</h2><p class="s">Veja quem tem acesso, autorize outro aparelho ou troque a senha.</p><button class="acao leve" data-t="seguranca">Abrir Segurança</button></div>`;
  },

  seguranca(M, u, d) {
    const dia = (ms) => `${curta(ms)} às ${hora(ms)}`;
    return `<div class="p"><h1>Segurança</h1><h2>Aparelhos com acesso</h2><ul>${d.acessos.map((a) => `<li class="linha"><div><h3>${esc(a.nome)}${a.este ? ', este aqui' : ''}</h3><small>Entrou em ${dia(a.criada)}. Usado ${ha(M.agora - a.vista)}</small></div>${a.este ? '' : `<button class="s" data-x="encerrar" data-i="${esc(a.id)}" style="min-height:44px">Tirar</button>`}</li>`).join('')}</ul>
<h2>Autorizar outro aparelho</h2>${u.autorizacao ? `<p class="s">Digite no aparelho novo, junto com a senha. Vale por 10 minutos, uma vez só. Nunca passe estes números a ninguém.</p><div class="codigo grande" id="autorizacao">${esc(u.autorizacao.slice(0, 4))} ${esc(u.autorizacao.slice(4))}</div>` : '<p class="s">Sem este código, ninguém entra, nem sabendo a sua senha.</p><form id="autorizar"><label for="confirma" class="s">Confirme a sua senha</label><input class="campo" id="confirma" type="password" autocomplete="current-password" required><button class="acao">Gerar o código</button></form>'}
<h2>Trocar a senha</h2><form id="trocar"><label for="atual" class="s">Senha atual</label><input class="campo" id="atual" type="password" autocomplete="current-password" required><label for="nova" class="s" style="display:block;margin-top:12px">Senha nova</label><input class="campo" id="nova" type="password" minlength="12" maxlength="200" autocomplete="new-password" required><button class="acao leve">Trocar a senha</button></form>
<h2>Encerrar acessos</h2><button class="acao leve" data-x="sairDeTodos">Tirar todos os outros aparelhos</button><button class="acao leve" data-x="sair">Sair deste aparelho</button><p class="erro" id="erro" role="status"></p></div>`;
  },
};

export function ficha(M, s) {
  const p = s.p;
  const N = [['hp', 'HP'], ['atk', 'Ataque'], ['def', 'Defesa'], ['spAtk', 'Atq. esp.'], ['spDef', 'Def. esp.'], ['speed', 'Veloc.']];
  const titulo = `<div class="cab"><div><h1 id="fnome">${esc(s.nome ?? 'Shiny')}</h1><p class="s">${esc(M.C[s.c].nome)}. ${s.antes ? 'Escapou, sem hora registrada' : s.quando ? `${s.pego ? 'Capturado' : 'Escapou'} ${quando(s.quando, M.agora)}` : 'Já estava na conta'}</p></div><button class="x" id="fechar" aria-label="Fechar">×</button></div>`;
  const retrato = `<div class="retrato">${imgShiny(s)}</div>`;
  if (s.antes) return `<div class="p">${titulo}${retrato}<p style="margin-top:16px">Este shiny apareceu quando a extensão não estava ligada. O jogo guardou a contagem, mas não o nome nem a hora.</p></div>`;
  if (!s.pego || !p) return `<div class="p">${titulo}${retrato}<p style="margin-top:16px">Não há status para mostrar: o jogo só sorteia os IVs quando a captura dá certo.</p></div>`;
  const pt = (i, r) => { const a = Math.PI / 3 * i - Math.PI / 2; return [150 + Math.cos(a) * r, 122 + Math.sin(a) * r]; };
  const pol = (r) => N.map((_, i) => pt(i, r(i)).map((x) => x.toFixed(1)).join()).join(' ');
  const iv = N.map(([c]) => Math.max(0, Math.min(32, Number(p.ivs?.[c]) || 0)));
  const v = p.valor;
  const pos = v && v.maior > v.menor ? (v.valor - v.menor) / (v.maior - v.menor) * 100 : 50;
  return `<div class="p">${titulo}${retrato}${p.ivs ? `<svg class="radar" viewBox="0 0 300 244" role="img" aria-label="${N.map(([, x], i) => `${x} ${iv[i]}`).join(', ')}"><polygon class="g" points="${pol(() => 84)}"/><polygon class="g" points="${pol(() => 42)}"/><polygon class="d" points="${pol((i) => iv[i] / 32 * 84)}"/>${N.map(([, x], i) => { const [a, b] = pt(i, i % 3 ? 108 : 102); return `<text x="${a}" y="${b + (i === 3 ? 8 : i ? 0 : -2)}">${x} ${iv[i]}</text>`; }).join('')}</svg>` : ''}
${nums([['Nível', f(p.nivel)], ['Potência', `P${f(p.potencia)}`], ['Nota', p.nota == null ? '-' : f(p.nota)], ['IV total', p.ivs ? `${iv.reduce((a, b) => a + b)} de 192` : '-']])}
${v ? `<div class="gema"><div><b class="n">${f(v.valor)}</b><p>gemas, valor estimado</p></div><p>Você recebe<br>${f(liq(v.valor))}</p></div><div class="faixa"><i style="left:${pos}%"></i></div><div class="eixo"><small>menor venda ${f(v.menor)}</small><small>maior ${f(v.maior)}</small></div><p class="s" style="margin-top:10px">Confiança ${esc(v.confianca)}, com base em ${pl(v.vendas, 'venda', 'vendas')}.</p>` : '<p style="margin-top:18px">Ainda sem valor. No PC, abra a tabela de preços do Mercado com o filtro de shiny, e o painel aprende com as vendas que aparecerem.</p>'}</div>`;
}
