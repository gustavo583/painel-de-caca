// NÚCLEO: as contas do painel. Não fala com o jogo nem com a internet.
// Script comum (não módulo) para servir igual no fundo, na página do painel e dentro da janela do jogo.
globalThis.PainelNucleo = (() => {
'use strict';
const COMISSAO = 0.15; // comissão do Mercado da Comunidade, segundo pokeidle.io
const DIA_MS = 86_400_000;
const MESMO_SHINY_MS = 15_000; // "bola falhou" e "fugiu" do mesmo shiny chegam juntos
const LIMITES = { historico: 500, atividade: 100, dias: 1500, vendas: 5000, vendasDias: 45, drops: 400 };

const contaVazia = () => ({
  desde: null, ultimaMsg: 0, ultimaBatalha: 0,
  jogador: {}, dias: {}, drops: {}, shinys: [], colecao: {}, atividade: [],
});

function dia(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const diaVazio = () => ({ abates: 0, capturas: 0, vistos: 0, pegos: 0, xp: 0, ouro: 0, desmaios: 0, bosses: 0, ativoMs: 0 });

function doDia(c, agora) {
  const k = dia(agora);
  if (!c.dias[k]) {
    c.dias[k] = diaVazio();
    for (const velho of Object.keys(c.dias).sort().slice(0, -LIMITES.dias)) delete c.dias[velho];
  }
  return c.dias[k];
}

function anotar(c, agora, tipo, texto) {
  c.atividade.unshift({ quando: agora, tipo, texto });
  c.atividade.length = Math.min(c.atividade.length, LIMITES.atividade);
}

const seguro = (k) => !(k in {}); // nomes como __proto__ não viram chave
function somarDrops(c, tudo, agora) {
  const lista = tudo.filter((d) => typeof d.nome === 'string' && seguro(d.nome) && Number.isFinite(d.qtd));
  const hoje = (doDia(c, agora).drops ??= {});
  for (const d of lista) if (hoje[d.nome] || Object.keys(hoje).length < 60) hoje[d.nome] = (hoje[d.nome] ?? 0) + d.qtd;
  for (const d of lista) if (c.drops[d.nome] || Object.keys(c.drops).length < LIMITES.drops) c.drops[d.nome] = (c.drops[d.nome] ?? 0) + d.qtd;
}

function shinyEscapou(c, ev, agora) {
  const ult = c.shinys[0];
  const mesmo = ult && !ult.pego && agora - ult.quando < MESMO_SHINY_MS
    && ult.via !== ev.k && (!ult.nome || !ev.nome || ult.nome === ev.nome);
  if (mesmo) {
    ult.nome ??= ev.nome;
    ult.nivel ??= ev.nivel;
    ult.via = 'ambos';
    const aviso = c.atividade.find((a) => a.tipo === 'escapou' && a.quando === ult.quando);
    if (aviso && ult.nome) aviso.texto = `Shiny ${ult.nome} escapou`;
    return;
  }
  somar(c, agora, 'vistos', 1);
  c.shinys.unshift({ quando: agora, pego: false, nome: ev.nome, nivel: ev.nivel, via: ev.k });
  c.shinys.length = Math.min(c.shinys.length, LIMITES.historico);
  anotar(c, agora, 'escapou', `Shiny ${ev.nome ?? ''} escapou`.replace('  ', ' '));
}

function capturou(c, ev, agora) {
  const p = ev.pokemon;
  if (p.shiny && p.id != null && c.shinys.some((s) => s.pego && s.pokemon.id === p.id)) return;
  somar(c, agora, 'capturas', 1);
  if (!p.shiny) return;
  somar(c, agora, 'vistos', 1);
  somar(c, agora, 'pegos', 1);
  c.shinys.unshift({ quando: agora, pego: true, nome: p.nome, nivel: p.nivel, pokemon: p, depot: ev.depot });
  c.shinys.length = Math.min(c.shinys.length, LIMITES.historico);
  if (p.id != null && seguro(p.id)) c.colecao[p.id] = p;
  anotar(c, agora, 'capturado', `Shiny ${p.nome ?? ''} capturado`.replace('  ', ' '));
}

// Soma no dia e no contador corrido, que serve para comparar com a sessão que o próprio jogo guarda.
const DA_SESSAO = ['abates', 'capturas', 'vistos', 'pegos', 'xp', 'ouro'];
function somar(c, quando, campo, q) {
  doDia(c, quando)[campo] += q;
  c.corrido ??= {};
  c.corrido[campo] = (c.corrido[campo] ?? 0) + q;
}
const ordenar = (c) => { c.shinys.sort((a, b) => b.quando - a.quando); c.shinys.length = Math.min(c.shinys.length, LIMITES.historico); };

// Shinys capturados antes da instalação, com a hora certa que o jogo anotou.
function importarCapturas(c, lista, agora) {
  for (const { quando, pokemon: p } of lista) {
    if (!(quando > 0) || quando > agora || p?.id == null || !seguro(p.id) || c.shinys.some((s) => s.pego && s.pokemon.id === p.id)) continue;
    c.shinys.push({ quando, pego: true, nome: p.nome, nivel: p.nivel, pokemon: { ...p, nota: p.nota ?? c.colecao[p.id]?.nota ?? null }, avisado: true });
    somar(c, quando, 'capturas', 1);
    somar(c, quando, 'vistos', 1);
    somar(c, quando, 'pegos', 1);
  }
  ordenar(c);
}

// Confere a contagem com a sessão do jogo. O que faltar (antes da instalação, ou com a extensão recarregando) entra no dia certo.
function conferirSessao(c, s, agora) {
  const inicio = agora - s.ms;
  const antes = c.sessao;
  const corrido = (c.corrido ??= {});
  const nova = !antes || DA_SESSAO.some((k) => s[k] < antes[k]);
  c.sessao = { inicio, em: agora, ...Object.fromEntries(DA_SESSAO.map((k) => [k, s[k]])) };
  let faltou = {};
  if (nova) {
    // O que veio antes da instalação entra no dia em que a sessão começou: qualquer período que inclua esse dia fica certo.
    if (!antes) {
      const ja = diaVazio();
      for (const [k, d] of Object.entries(c.dias)) if (k >= dia(inicio)) for (const campo of Object.keys(ja)) ja[campo] += d[campo] ?? 0;
      faltou = Object.fromEntries(DA_SESSAO.map((k) => [k, Math.max(0, s[k] - ja[k])]));
      const d = doDia(c, inicio);
      d.ativoMs = (d.ativoMs ?? 0) + Math.max(0, s.ms - ja.ativoMs);
      if (inicio < c.desde) {
        if (dia(inicio) !== dia(c.desde)) c.aoVivo = c.desde;
        c.desde = inicio;
      }
    }
  } else {
    const deHoje = dia(antes.em) === dia(agora);
    for (const k of DA_SESSAO) {
      const q = s[k] + c.folga[k] - (corrido[k] ?? 0);
      if (q > 0 && deHoje) faltou[k] = q;
      else if (q > 0) corrido[k] = (corrido[k] ?? 0) + q;
    }
  }
  for (const [k, q] of Object.entries(faltou)) if (q > 0) somar(c, nova ? inicio : agora, k, q);
  // Shiny que escapou sem a extensão ver: entra na lista, sem nome nem hora exata.
  const sumidos = Math.min(20, (faltou.vistos ?? 0) - (faltou.pegos ?? 0));
  for (let i = 0; i < sumidos; i++) c.shinys.push({ quando: (nova ? inicio : antes.em) + i, pego: false, nome: null, nivel: null, antes: true, avisado: true });
  if (sumidos > 0) ordenar(c);
  if (nova) c.folga = Object.fromEntries(DA_SESSAO.map((k) => [k, (corrido[k] ?? 0) - s[k]]));
}

function aplicar(c, tipo, dados, agora) {
  c.desde ??= agora;
  c.ultimaMsg = tipo === 'pulso' ? Math.max(c.ultimaMsg, dados) : agora;
  if (tipo === 'conta') {
    if (dados.level > c.jogador.level) anotar(c, agora, 'nivel', `Treinador subiu para o nível ${dados.level}`);
    Object.assign(c.jogador, dados);
  } else if (tipo === 'totais') {
    c.totais = dados;
  } else if (tipo === 'inicial') {
    c.inicial = dados;
  } else if (tipo === 'capturasAntigas') {
    importarCapturas(c, dados, agora);
  } else if (tipo === 'sessao') {
    conferirSessao(c, dados, agora);
  } else if (tipo === 'colecao') {
    c.colecao = Object.fromEntries(dados.filter((p) => p.id != null && seguro(p.id)).map((p) => [p.id, p]));
  } else if (tipo === 'shinyMudou') {
    if (dados.id != null && seguro(dados.id)) c.colecao[dados.id] = dados;
    const h = c.shinys.find((s) => s.pego && s.pokemon.id === dados.id);
    if (h) h.pokemon.nota ??= dados.nota;
  } else if (tipo === 'nota') {
    const h = c.shinys.find((s) => s.pego && s.pokemon.id === dados.id);
    if (h) h.pokemon.nota = dados.nota;
    if (seguro(dados.id) && c.colecao[dados.id]) c.colecao[dados.id].nota = dados.nota;
  } else if (tipo === 'sairam') {
    for (const id of dados) delete c.colecao[id];
  } else if (tipo === 'batalha') {
    // Tempo caçando: soma os intervalos curtos entre batalhas; pausas longas ficam de fora.
    if (agora - c.ultimaBatalha < 60_000) doDia(c, agora).ativoMs = (doDia(c, agora).ativoMs ?? 0) + Math.max(0, agora - c.ultimaBatalha);
    c.ultimaBatalha = agora;
    for (const ev of dados) {
      if (ev.k === 'abate') {
        somar(c, agora, 'abates', 1);
        somar(c, agora, 'xp', ev.xp);
        somar(c, agora, 'ouro', ev.ouro);
        somarDrops(c, ev.drops, agora);
      } else if (ev.k === 'desmaio') doDia(c, agora).desmaios++;
      else if (ev.k === 'boss') {
        doDia(c, agora).bosses++;
        somar(c, agora, 'xp', ev.xp ?? 0);
        somar(c, agora, 'ouro', ev.ouro ?? 0);
        somarDrops(c, ev.drops, agora);
        anotar(c, agora, 'boss', `Boss ${ev.nome ?? ''} derrotado`.replace('  ', ' '));
      } else if (ev.k === 'capturado') capturou(c, ev, agora);
      else if ((ev.k === 'fugiu' || (ev.k === 'bola' && !ev.pegou)) && ev.shiny) shinyEscapou(c, ev, agora);
    }
  }
  return c;
}

function juntarVendas(atuais, novas, agora) {
  const porId = new Map(atuais.map((v) => [v.id, v]));
  for (const v of novas) porId.set(v.id, v);
  return [...porId.values()]
    .filter((v) => agora - v.quando < LIMITES.vendasDias * DIA_MS)
    .sort((a, b) => b.quando - a.quando)
    .slice(0, LIMITES.vendas);
}

function resumo(c, dias, agora) {
  const inicio = dias ? dia(agora - (dias - 1) * DIA_MS) : '';
  const total = diaVazio();
  for (const [k, d] of Object.entries(c.dias)) if (k >= inicio) for (const campo of Object.keys(total)) total[campo] += d[campo] ?? 0;
  return { ...total, escaparam: total.vistos - total.pegos };
}

const somaIvs = (ivs) => (ivs && Object.values(ivs).every((v) => v !== null) ? Object.values(ivs).reduce((a, b) => a + b, 0) : null);

const mediana = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Estimativa pela mediana de vendas reais de shinys da mesma espécie. Quanto menos parecidas, menor a confiança.
function avaliar(p, vendas) {
  if (p?.especie == null) return null;
  const nivelParecido = (v) => v.nivel === null || p.nivel === null || (v.nivel <= 250 && p.nivel <= 250) || Math.abs(v.nivel - p.nivel) <= 50;
  // P5 dobra os status: nunca se compara um P5 com outra potência.
  const especie = vendas.filter((v) => v.especie === p.especie && nivelParecido(v) && (v.potencia === 5) === (p.potencia === 5));
  const mesmaPotencia = especie.filter((v) => v.potencia === p.potencia);
  const parecidas = mesmaPotencia.filter((v) => p.nota !== null && v.nota !== null && Math.abs(v.nota - p.nota) <= 0.5);
  const [base, confianca] = parecidas.length >= 5 ? [parecidas, 'boa']
    : parecidas.length >= 3 ? [parecidas, 'média']
      : mesmaPotencia.length >= 3 ? [mesmaPotencia, 'baixa'] : [especie, 'baixa'];
  if (!base.length) return null;
  const precos = base.map((v) => v.preco);
  const valor = Math.round(mediana(precos));
  return { valor, liquido: Math.floor(valor * (1 - COMISSAO)), menor: Math.min(...precos), maior: Math.max(...precos), vendas: base.length, confianca };
}

function situacao(c, agora) {
  if (agora - c.ultimaMsg > 60_000) return 'sem sinal';
  if (agora - c.ultimaBatalha > 3 * 60_000) return 'parado';
  return 'caçando';
}

// O resumo que vai para o app do celular. Sem token, e-mail ou senha: só números e shinys.
function pacote(c, vendas, agora) {
  const corte = dia(agora - 59 * DIA_MS);
  const comValor = (p) => ({ ...p, valor: avaliar(p, vendas) });
  return {
    situacao: situacao(c, agora), desde: c.desde, aoVivo: c.aoVivo ?? null, inicial: c.inicial ?? null, ultimaBatalha: c.ultimaBatalha, jogador: c.jogador, totais: c.totais ?? null, sessao: c.sessao ?? null,
    dias: Object.fromEntries(Object.entries(c.dias).filter(([k]) => k >= corte)),
    shinys: c.shinys.slice(0, 100).map(({ quando, pego, nome, nivel, antes, pokemon }) => ({ quando, pego, nome, nivel, ...(antes && { antes }), ...(pokemon && { pokemon: comValor(pokemon) }) })),
    colecao: Object.values(c.colecao).slice(0, 150).map(comValor),
    atividade: c.atividade.slice(0, 40),
  };
}

function textoShiny(s, vendas) {
  if (!s.pego) return `${s.nome ?? 'Shiny'}${s.nivel ? `, nível ${s.nivel}` : ''}`;
  const p = s.pokemon;
  const total = somaIvs(p.ivs);
  const v = avaliar(p, vendas);
  const partes = [`nível ${p.nivel ?? '?'}`, `P${p.potencia ?? '?'}`];
  if (p.nota !== null) partes.push(`nota ${p.nota.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}`);
  if (total !== null) partes.push(`IV ${total} de 192`);
  return `${p.nome ?? 'Shiny'}, ${partes.join(', ')}\n${v ? `Vale cerca de ${v.valor.toLocaleString('pt-BR')} gemas` : 'Ainda sem vendas para estimar o valor'}`;
}

return { pacote, textoShiny, COMISSAO, contaVazia, dia, aplicar, juntarVendas, resumo, somaIvs, avaliar, situacao };
})();
