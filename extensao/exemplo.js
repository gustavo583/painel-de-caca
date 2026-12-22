// Dados inventados, só para mostrar o painel antes de ligar no jogo.
globalThis.painelExemplo = (() => {
'use strict';
const { aplicar, contaVazia } = PainelNucleo;
const ivs = (hp, atk, def, spAtk, spDef, speed) => ({ hp, atk, def, spAtk, spDef, speed });

return function exemplo(agora) {
  const c = contaVazia();
  const min = 60_000;
  const lote = (atras, eventos) => aplicar(c, 'batalha', eventos, agora - atras);
  const abates = (q) => Array.from({ length: q }, (_, i) => ({ k: 'abate', nome: 'Exemplo', xp: 420, ouro: 310, drops: i % 9 ? [] : [{ nome: 'Item de exemplo', qtd: 1 }] }));
  aplicar(c, 'conta', { level: 211, orbs: 640 }, agora - 200 * min);
  lote(3 * 1440 * min, [...abates(900), { k: 'bola', pegou: false, shiny: true, nome: 'Gengar', nivel: 88 }]);
  lote(1440 * min, [...abates(1400), { k: 'capturado', depot: true, pokemon: { id: 1, especie: 149, nome: 'Dragonite', nivel: 112, shiny: true, potencia: 2, qualidade: 1.2, nota: 5.8, ivs: ivs(24, 30, 18, 21, 15, 27) } }]);
  lote(90 * min, [...abates(700), { k: 'bola', pegou: false, shiny: true, nome: 'Tyranitar', nivel: 120 }]);
  aplicar(c, 'conta', { level: 212 }, agora - 60 * min);
  lote(40 * min, [...abates(300), { k: 'capturado', depot: false, pokemon: { id: 2, especie: 445, nome: 'Garchomp', nivel: 118, shiny: true, potencia: 1, qualidade: 1.1, nota: 5.1, ivs: ivs(19, 28, 22, 12, 20, 31) } }]);
  lote(0, abates(4));
  const vendas = [5200, 5600, 5900, 6100, 6400].map((preco, i) => ({ id: `ex${i}`, quando: agora - i * 1440 * min, especie: 149, preco, nota: 5.6 + i / 10, nivel: 110, potencia: 2 }));
  return { contas: { 'Treinador Exemplo': c }, vendas, formatos: {} };
};
})();
