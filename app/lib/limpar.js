// LIMPAR: só entra no banco o que está nesta lista, no formato e no tamanho certos.
// Se algum dia chegar um token, e-mail ou qualquer campo estranho, ele é jogado fora aqui.
const num = (x) => (typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e15 ? x : null);
export const texto = (x, max) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim().slice(0, max) || null : null);
const lista = (x, max) => (Array.isArray(x) ? x.slice(0, max).filter((i) => i && typeof i === 'object') : []);
const numeros = (x, campos) => Object.fromEntries(campos.map((k) => [k, num(x?.[k])]));
const proibido = (k) => k in {}; // __proto__, constructor e parentes

const pokemon = (p) => ({
  id: typeof p.id === 'string' ? texto(p.id, 60) : num(p.id),
  nome: texto(p.nome, 40),
  ...numeros(p, ['especie', 'nivel', 'potencia', 'qualidade', 'nota']),
  ivs: p.ivs && typeof p.ivs === 'object' ? numeros(p.ivs, ['hp', 'atk', 'def', 'spAtk', 'spDef', 'speed']) : null,
  valor: p.valor && num(p.valor.valor) !== null
    ? { ...numeros(p.valor, ['valor', 'liquido', 'menor', 'maior', 'vendas']), confianca: ['boa', 'média', 'baixa'].includes(p.valor.confianca) ? p.valor.confianca : 'baixa' }
    : null,
});
function dia(d) {
  const drops = Object.entries(d?.drops && typeof d.drops === 'object' ? d.drops : {}).slice(0, 60)
    .map(([k, v]) => [texto(k, 60), num(v)]).filter(([k, v]) => k && !proibido(k) && v !== null);
  return { ...Object.fromEntries(Object.entries(numeros(d, ['abates', 'capturas', 'vistos', 'pegos', 'xp', 'ouro', 'desmaios', 'bosses', 'ativoMs'])).map(([k, v]) => [k, v ?? 0])), drops: Object.fromEntries(drops) };
}

export const nomeDeConta = (x) => { const n = texto(x, 40); return n && !proibido(n) ? n : null; };
export function limparConta(d) {
  return {
    situacao: ['caçando', 'parado', 'sem sinal'].includes(d.situacao) ? d.situacao : 'sem sinal',
    ...numeros(d, ['desde', 'aoVivo', 'ultimaBatalha']),
    jogador: numeros(d.jogador, ['level', 'xp', 'gold', 'orbs']),
    totais: d.totais && typeof d.totais === 'object' ? numeros(d.totais, ['abates', 'capturas', 'vistos', 'pegos']) : null,
    inicial: d.inicial && typeof d.inicial === 'object' ? { ...numeros(d.inicial, ['abates', 'especie']), nome: texto(d.inicial.nome, 40), shiny: d.inicial.shiny === true } : null,
    sessao: d.sessao && typeof d.sessao === 'object' ? numeros(d.sessao, ['inicio', 'abates', 'capturas', 'vistos', 'pegos', 'xp', 'ouro']) : null,
    dias: Object.fromEntries(Object.entries(d.dias && typeof d.dias === 'object' ? d.dias : {}).filter(([k]) => /^\d{4}-\d\d-\d\d$/.test(k)).slice(-62).map(([k, v]) => [k, dia(v)])),
    shinys: lista(d.shinys, 100).filter((s) => num(s.quando) !== null).map((s) => ({
      quando: s.quando, pego: s.pego === true, nome: texto(s.nome, 40), nivel: num(s.nivel), ...(s.antes === true && { antes: true }), ...(s.pokemon && typeof s.pokemon === 'object' && { pokemon: pokemon(s.pokemon) }),
    })),
    colecao: lista(d.colecao, 150).map(pokemon),
    atividade: lista(d.atividade, 40).filter((a) => num(a.quando) !== null).map((a) => ({ quando: a.quando, tipo: texto(a.tipo, 20), texto: texto(a.texto, 160) ?? '' })),
  };
}
