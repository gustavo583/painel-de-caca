import test from 'node:test';
import assert from 'node:assert/strict';
import '../extensao/nucleo.js';

const { aplicar, avaliar, contaVazia, juntarVendas, resumo, situacao } = globalThis.PainelNucleo;

const T = new Date(2026, 11, 22, 12).getTime();
const poke = (x = {}) => ({ id: 7, especie: 149, nome: 'Dragonite', nivel: 100, shiny: true, potencia: 1, nota: null, ivs: null, ...x });
const bat = (c, ev, t = T) => aplicar(c, 'batalha', ev, t);
const venda = (x) => ({ id: Math.random().toString(36), quando: T, especie: 149, nivel: 100, potencia: 1, nota: 5, preco: 1000, ...x });

test('captura e fuga contam como vistos, uma vez cada', () => {
  const c = contaVazia();
  bat(c, [{ k: 'capturado', pokemon: poke() }, { k: 'capturado', pokemon: poke() }]);
  bat(c, [{ k: 'bola', pegou: false, shiny: true, nome: null, nivel: null }, { k: 'fugiu', shiny: true, nome: 'Gengar', nivel: 80 }]);
  const r = resumo(c, 1, T);
  assert.deepEqual([r.vistos, r.pegos, r.escaparam], [2, 1, 1]);
  assert.equal(c.shinys[0].nome, 'Gengar');
});
test('duas bolas perdidas em shinys diferentes são dois vistos', () => {
  const c = contaVazia();
  bat(c, [{ k: 'bola', pegou: false, shiny: true, nome: 'A' }]);
  bat(c, [{ k: 'bola', pegou: false, shiny: true, nome: 'A' }], T + 5000);
  assert.equal(resumo(c, 1, T).vistos, 2);
});
test('bola que pegou ou comum não conta como shiny perdido', () => {
  const c = contaVazia();
  bat(c, [{ k: 'bola', pegou: true, shiny: true }, { k: 'bola', pegou: false, shiny: false }, { k: 'fugiu', shiny: false }]);
  assert.equal(resumo(c, 1, T).vistos, 0);
});
test('períodos separam os dias', () => {
  const c = contaVazia();
  bat(c, [{ k: 'abate', xp: 1, ouro: 2, drops: [] }], T - 3 * 864e5);
  bat(c, [{ k: 'abate', xp: 1, ouro: 2, drops: [{ nome: 'X', qtd: 2 }] }]);
  assert.deepEqual([1, 7, 0].map((d) => resumo(c, d, T).abates), [1, 2, 2]);
  assert.equal(c.drops.X, 2);
});
test('nota que chega depois entra no shiny', () => {
  const c = contaVazia();
  bat(c, [{ k: 'capturado', pokemon: poke() }]);
  aplicar(c, 'nota', { id: 7, nota: 5.5 }, T);
  assert.equal(c.colecao[7].nota, 5.5);
  assert.equal(c.shinys[0].pokemon.nota, 5.5);
});
test('valor: mediana, comissão e confiança', () => {
  const v = [900, 1000, 1100, 1200, 9000].map((preco) => venda({ preco }));
  const a = avaliar(poke({ nota: 5.2 }), v);
  assert.deepEqual([a.valor, a.liquido, a.vendas, a.confianca], [1100, 935, 5, 'boa']);
  assert.equal(avaliar(poke({ nota: 9 }), v).confianca, 'baixa');
  assert.equal(avaliar(poke({ especie: 1 }), v), null);
  assert.equal(avaliar(poke({ potencia: 5 }), v), null);
});
test('vendas repetidas não duplicam e as antigas saem', () => {
  const a = venda({ id: 'a' });
  assert.equal(juntarVendas([a], [a, venda({ id: 'b', quando: T - 60 * 864e5 })], T).length, 1);
});
test('situação', () => {
  const c = contaVazia();
  bat(c, []);
  assert.equal(situacao(c, T + 1000), 'caçando');
  aplicar(c, 'pulso', T + 240_000, T + 240_000);
  assert.equal(situacao(c, T + 240_000), 'parado');
  assert.equal(situacao(c, T + 400_000), 'sem sinal');
});
const sessao = (x = {}) => ({ ms: 5 * 36e5, abates: 12000, capturas: 30, vistos: 1, pegos: 0, xp: 9000, ouro: 7000, ...x });
test('sessão de hoje traz o que veio antes da instalação, sem contar duas vezes', () => {
  const c = contaVazia();
  bat(c, Array.from({ length: 58 }, () => ({ k: 'abate', xp: 1, ouro: 1, drops: [] })));
  aplicar(c, 'sessao', sessao(), T);
  let r = resumo(c, 1, T);
  assert.deepEqual([r.abates, r.capturas, r.vistos, r.xp, r.ouro], [12000, 30, 1, 9000, 7000]);
  assert.deepEqual([c.shinys.length, c.shinys[0].antes, c.shinys[0].avisado], [1, true, true]);
  for (let i = 1; i <= 20; i++) {
    bat(c, [{ k: 'abate', xp: 1, ouro: 1, drops: [] }], T + i * 1000);
    aplicar(c, 'sessao', sessao({ abates: 12000 + i - 1, xp: 9000 + i, ouro: 7000 + i, ms: 5 * 36e5 + i * 1000 }), T + i * 1000);
  }
  assert.equal(resumo(c, 1, T).abates, 12020);
});
test('buraco com a extensão parada é preenchido; sessão reiniciada não apaga nem repete', () => {
  const c = contaVazia();
  bat(c, []);
  aplicar(c, 'sessao', sessao(), T);
  aplicar(c, 'sessao', sessao({ abates: 12100, vistos: 2, ms: 5 * 36e5 + 6e5 }), T + 6e5);
  assert.deepEqual([resumo(c, 1, T).abates, c.shinys.length], [12100, 2]);
  aplicar(c, 'sessao', sessao({ abates: 0, capturas: 0, vistos: 0, xp: 0, ouro: 0, ms: 1000 }), T + 7e5);
  bat(c, [{ k: 'abate', xp: 1, ouro: 1, drops: [] }], T + 8e5);
  aplicar(c, 'sessao', sessao({ abates: 1, capturas: 0, vistos: 0, xp: 1, ouro: 1, ms: 1e5 }), T + 8e5);
  assert.equal(resumo(c, 1, T).abates, 12101);
});
test('sessão que começou ontem entra no dia em que começou, não em hoje', () => {
  const c = contaVazia();
  bat(c, [{ k: 'abate', xp: 1, ouro: 1, drops: [] }]);
  aplicar(c, 'sessao', sessao({ ms: 40 * 36e5 }), T);
  assert.deepEqual([1, 7].map((d) => resumo(c, d, T).abates), [1, 12000]);
  assert.deepEqual([c.aoVivo, c.desde], [T, T - 40 * 36e5]);
  assert.equal(c.sessao.abates, 12000);
});
test('capturas antigas entram na data certa e uma vez só', () => {
  const c = contaVazia();
  aplicar(c, 'colecao', [poke({ nota: 5 })], T);
  const lista = [{ quando: T - 2 * 36e5, pokemon: poke() }, { quando: T - 3 * 864e5, pokemon: poke({ id: 8 }) }];
  aplicar(c, 'capturasAntigas', lista, T);
  aplicar(c, 'capturasAntigas', lista, T);
  aplicar(c, 'sessao', sessao({ vistos: 1, pegos: 1 }), T);
  assert.deepEqual([resumo(c, 1, T).vistos, resumo(c, 7, T).pegos, c.shinys.length, c.shinys[0].pokemon.nota], [1, 2, 2, 5]);
});
test('boss soma XP e coins', () => {
  const c = contaVazia();
  bat(c, [{ k: 'boss', nome: 'B', xp: 50, ouro: 70, drops: [] }]);
  assert.deepEqual([resumo(c, 1, T).xp, resumo(c, 1, T).ouro, resumo(c, 1, T).abates], [50, 70, 0]);
});
