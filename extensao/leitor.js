// LEITOR: roda na página do jogo e escuta as mensagens que o servidor já manda para ela.
// Não chama send(), não abre conexão, não clica e não guarda token nem senha.
// Só quatro tipos de mensagem são abertos; da mensagem de gemas, só o saldo. Do resto, nada além do nome do tipo.
(() => {
  'use strict';
  const LIDOS = new Set(['welcome', 'estado', 'batalha', 'market']);
  const EVENTOS = new Set(['morte', 'bossMorto', 'bola', 'capturado', 'fugiu']);
  const CAMPOS_CONTA = ['level', 'xp', 'gold', 'orbs'];
  const ESPERA_NOTA_MS = 5 * 60_000;

  let nick = null;
  let conta = {};
  let ultimaMsg = 0;
  const nomesItens = new Map();
  const shinys = new Map(); // id -> shiny da conta, para completar as atualizações parciais
  let dex = new Map(); // espécie -> abates e capturas de toda a vida da conta
  let inicial = null; // o Pokémon inicial: o jogo conta nele os abates para o Ao2 e o TM
  const semNota = new Map(); // id do Pokémon recém-capturado -> quando foi capturado
  const formatos = new Map(); // formato já anotado -> texto, para não repetir

  const num = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
  const passar = (tipo, dados) => window.postMessage({ painelPokeidle: 1, tipo, conta: nick, dados }, location.origin);

  const resumoPokemon = (p) => ({
    id: p.id ?? null,
    especie: num(p.speciesId ?? p.pokeId),
    nome: p.nome ?? p.name ?? null,
    nivel: num(p.level),
    shiny: p.shiny === true,
    potencia: num(p.potencia),
    qualidade: num(p.quality ?? p.qualidade),
    nota: num(p.nota),
    ivs: p.ivs && typeof p.ivs === 'object'
      ? Object.fromEntries(['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed'].map((k) => [k, num(p.ivs[k])]))
      : null,
  });

  const drops = (lista) => (Array.isArray(lista) ? lista : []).map((d) => ({
    nome: d.nome ?? nomesItens.get(Number(d.itemId)) ?? `Item ${d.itemId ?? '?'}`,
    qtd: num(d.qtd) ?? 1,
  }));

  // Diagnóstico: guarda só os NOMES dos campos e o tipo de cada um, nunca os valores.
  function formato(v, fundo = 0) {
    if (v === null) return 'nulo';
    if (Array.isArray(v)) return v.length ? [fundo > 4 ? '...' : formato(v[0], fundo + 1)] : [];
    if (typeof v !== 'object') return typeof v;
    if (fundo > 4) return '...';
    const chaves = Object.keys(v);
    // Mapas (por número ou grandes demais) viram uma linha só: a chave pode ser um dado, não um nome de campo.
    if (chaves.length && (chaves.every((k) => /^\d+$/.test(k)) || chaves.length > 80)) return { '<chave>': formato(v[chaves[0]], fundo + 1) };
    return Object.fromEntries(chaves.map((k) => [k, formato(v[k], fundo + 1)]));
  }
  function anotarFormato(rotulo, valor) {
    if (formatos.size >= 60 || formatos.has(rotulo)) return;
    const f = formato(valor);
    formatos.set(rotulo, f);
    passar('formato', { rotulo, formato: f });
  }

  // Os totais da conta desde sempre: a mesma soma que o jogo mostra no seu perfil.
  function lerPokedex(e, inicio) {
    if (e.pokedex && typeof e.pokedex === 'object') dex = new Map(Object.entries(e.pokedex));
    else if (inicio) dex = new Map();
    for (const [k, v] of Object.entries(e.dexMud ?? {})) dex.set(k, v);
    for (const k of Array.isArray(e.dexFora) ? e.dexFora : []) dex.delete(String(k));
    if (!dex.size || !(e.pokedex || e.dexMud || e.dexFora)) return;
    const t = { abates: 0, capturas: 0, vistos: 0, pegos: 0 };
    for (const v of dex.values()) {
      t.abates += num(v?.k) ?? 0;
      t.capturas += num(v?.c) ?? 0;
      t.vistos += num(v?.sv) ?? 0;
      t.pegos += num(v?.sc) ?? 0;
    }
    passar('totais', t);
  }

  // A contagem do Ao2 e do TM é do próprio jogo: só valem os abates que o inicial faz como Pokémon ativo.
  function verInicial(p) {
    if (p?.starter !== true || p.id == null) return;
    const abates = num(p.abatesInicial) ?? 0;
    if (inicial && inicial.id !== p.id && abates < (num(inicial.abatesInicial) ?? 0)) return;
    const igual = inicial?.id === p.id && inicial.abatesInicial === p.abatesInicial && inicial.speciesId === p.speciesId && inicial.shiny === p.shiny;
    inicial = p;
    if (!igual) passar('inicial', { abates, especie: num(p.speciesId ?? p.pokeId), nome: p.nome ?? p.name ?? null, shiny: p.shiny === true });
  }

  // O jogo guarda neste PC a sessão atual e as últimas 100 capturas. É daqui que vem o que aconteceu antes da instalação.
  // Só estas duas gavetas são abertas, pelo nome exato. O acesso da conta fica em outra, que nunca é lida.
  const gaveta = (nome) => { try { return JSON.parse(localStorage.getItem(`${nome}:${nick.toLowerCase()}`)); } catch { return null; } };
  let capturasLidas = null;
  function lerGuardado() {
    if (!nick) return;
    if (capturasLidas !== nick) {
      capturasLidas = nick;
      const lista = gaveta('capturas-hist');
      const antigas = (Array.isArray(lista) ? lista.slice(0, 100) : []).filter((c) => c?.shiny === true && num(c.em) !== null && c.id != null);
      passar('capturasAntigas', antigas.map((c) => ({ quando: num(c.em), pokemon: resumoPokemon(c) })));
    }
    const s = gaveta('sessao-hunt');
    if (!s || typeof s !== 'object' || num(s.ms) === null) return;
    passar('sessao', { ms: num(s.ms), abates: num(s.abates) ?? 0, capturas: num(s.capturas) ?? 0, vistos: num(s.shiniesVistos) ?? 0, pegos: num(s.shinies) ?? 0, xp: num(s.xpTreinador) ?? 0, ouro: num(s.gold) ?? 0 });
  }

  function lerEstado(e, inicio) {
    if (!e || typeof e !== 'object') return;
    anotarFormato(inicio ? 'estado inicial' : 'estado', e);
    if (e.nick) nick = String(e.nick);
    const novo = {};
    for (const k of CAMPOS_CONTA) if (num(e[k]) !== null && num(e[k]) !== conta[k]) novo[k] = num(e[k]);
    if (Object.keys(novo).length) {
      Object.assign(conta, novo);
      passar('conta', novo);
    }
    lerPokedex(e, inicio);
    const lista = Array.isArray(e.pokemons) ? e.pokemons : null;
    if (lista) {
      inicial = null;
      for (const p of lista) verInicial(p);
      shinys.clear();
      for (const p of lista) if (p?.shiny === true) shinys.set(p.id, p);
      passar('colecao', [...shinys.values()].map(resumoPokemon));
    }
    const agora = Date.now();
    for (const [id, quando] of semNota) if (agora - quando > ESPERA_NOTA_MS) semNota.delete(id);
    for (const p of Array.isArray(e.pkMud) ? e.pkMud : []) {
      if (!p) continue;
      verInicial(p);
      if (p.shiny === true) { shinys.set(p.id, p); passar('shinyMudou', resumoPokemon(p)); }
      if (semNota.has(p.id) && num(p.nota) !== null) {
        semNota.delete(p.id);
        passar('nota', { id: p.id, nota: num(p.nota) });
      }
    }
    // Nível e potência que mudam chegam em pedaços: completa com o que já se sabia do shiny.
    for (const p of Array.isArray(e.pkParcial) ? e.pkParcial : []) {
      if (inicial && p?.id === inicial.id) verInicial({ ...inicial, ...p });
      if (!shinys.has(p?.id)) continue;
      const antes = JSON.stringify(resumoPokemon(shinys.get(p.id)));
      const inteiro = { ...shinys.get(p.id), ...p };
      shinys.set(p.id, inteiro);
      if (JSON.stringify(resumoPokemon(inteiro)) !== antes) passar('shinyMudou', resumoPokemon(inteiro));
    }
    if (Array.isArray(e.pkFora) && e.pkFora.length) {
      for (const id of e.pkFora) shinys.delete(id);
      passar('sairam', e.pkFora);
    }
  }

  function lerBatalha(lista) {
    const saida = [];
    for (const e of Array.isArray(lista) ? lista : []) {
      if (!e?.k) continue;
      anotarFormato(`batalha: ${e.k}`, e);
      if (!EVENTOS.has(e.k)) continue;
      if (e.k === 'morte') {
        saida.push(e.quem === 'selvagem'
          ? { k: 'abate', nome: e.nome ?? null, xp: num(e.xpTreinador ?? e.xp) ?? 0, ouro: num(e.ouro) ?? 0, drops: drops(e.drops) }
          : { k: 'desmaio' });
      } else if (e.k === 'bossMorto') saida.push({ k: 'boss', nome: e.nome ?? null, xp: num(e.xpTreinador ?? e.xp) ?? 0, ouro: num(e.valor) ?? 0, drops: drops(e.drops) });
      else if (e.k === 'bola') saida.push({ k: 'bola', pegou: e.sucesso === true, shiny: e.shiny === true, nome: e.nome ?? null, nivel: num(e.level) });
      else if (e.k === 'fugiu') saida.push({ k: 'fugiu', shiny: e.shiny === true, nome: e.nome ?? null, nivel: num(e.level) });
      else if (e.k === 'capturado' && e.pokemon) {
        const p = resumoPokemon(e.pokemon);
        if (p.id != null && p.nota === null) semNota.set(p.id, Date.now());
        saida.push({ k: 'capturado', pokemon: p, depot: e.paraDepot === true });
      }
    }
    // Mesmo sem nada para contar, avisa que a batalha está andando.
    passar('batalha', saida);
  }

  // Tabela de preços do Mercado: só chega quando VOCÊ abre essa tela. Nomes de jogadores ficam de fora.
  function lerMercado(m) {
    anotarFormato(`mercado: ${m.aba ?? '?'}`, m);
    if (m.aba !== 'historicoGlobal') return;
    const vendas = [];
    for (const l of Array.isArray(m.linhas) ? m.linhas : []) {
      const f = l?.ficha;
      if (l?.tipo !== 'pokemon' || l.moeda !== 'orb' || f?.shiny !== true) continue;
      if (l.leilao === true || l.contaBanida === true || f.leilao === true) continue;
      const preco = num(l.bruto ?? l.preco ?? l.valor);
      const quando = num(l.em) ?? Date.parse(l.em);
      const especie = num(f.speciesId ?? f.especieId);
      if (!(preco > 0) || !Number.isFinite(quando) || especie === null) continue;
      vendas.push({ id: String(l.id ?? `${quando}-${especie}-${preco}`), quando, especie, preco, nota: num(f.nota), nivel: num(f.level ?? f.nivel), potencia: num(f.potencia) });
    }
    if (vendas.length) passar('vendas', vendas);
  }

  function aoReceber(ev) {
    if (typeof ev.data !== 'string') return;
    ultimaMsg = Date.now();
    const tipo = /"t"\s*:\s*"([^"]{1,40})"/.exec(ev.data.slice(0, 200))?.[1];
    if (tipo === 'orbs') {
      const saldo = num(/"saldo"\s*:\s*(\d+(?:\.\d+)?)/.exec(ev.data)?.[1]);
      if (nick && saldo !== null && saldo !== conta.orbs) { conta.orbs = saldo; passar('conta', { orbs: saldo }); }
      return;
    }
    if (!LIDOS.has(tipo)) return;
    try {
      const m = JSON.parse(ev.data);
      if (m.t === 'welcome') {
        for (const i of Array.isArray(m.itensNossos) ? m.itensNossos : []) if (i?.id != null) nomesItens.set(Number(i.id), i.nome ?? i.name);
        conta = {};
        lerEstado(m.estado, true);
      } else if (m.t === 'estado') lerEstado(m.estado, false);
      else if (m.t === 'batalha') lerBatalha(m.ev);
      else if (m.t === 'market') lerMercado(m);
    } catch (erro) {
      // Um formato inesperado não pode atrapalhar o jogo.
      console.warn('[Painel PokeIdle] mensagem não entendida:', tipo, erro?.message);
    }
  }

  const Original = window.WebSocket;
  window.WebSocket = class WebSocket extends Original {
    constructor(...args) {
      super(...args);
      const host = new URL(this.url).hostname;
      if (host === 'pokeidle.io' || host.endsWith('.pokeidle.io')) this.addEventListener('message', aoReceber);
    }
  };

  setInterval(() => { if (ultimaMsg) { passar('pulso', ultimaMsg); lerGuardado(); } }, 15_000);
  setTimeout(() => { if (ultimaMsg) lerGuardado(); }, 6000);
})();
