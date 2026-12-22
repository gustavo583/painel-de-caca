// CONSTRUIR: roda na Vercel antes de publicar. Copia as fontes, baixa os Pokémon e desenha os ícones do app.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deflateSync } from 'node:zlib';

const fontes = 'node_modules/@fontsource';
fs.copyFileSync(`${fontes}/lilita-one/files/lilita-one-latin-400-normal.woff2`, 'public/lilita.woff2');
fs.copyFileSync(`${fontes}-variable/figtree/files/figtree-latin-wght-normal.woff2`, 'public/figtree.woff2');

// Os Pokémon: desenhos do repositório PokeAPI/sprites, sempre da mesma versão, conferida pelo git.
const VERSAO = 'd7b009d97244ac1454f6ef44ed808ad5b9f8edab';
const NOMES = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species.csv';
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'sprites-'));
const git = (...a) => execFileSync('git', ['-C', pasta, ...a], { stdio: ['ignore', 'ignore', 'inherit'] });
git('init', '-q');
git('remote', 'add', 'origin', 'https://github.com/PokeAPI/sprites');
git('sparse-checkout', 'set', 'sprites/pokemon/shiny');
git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', VERSAO);
git('checkout', '-q', 'FETCH_HEAD');
const ULTIMO = 1025;
for (const [destino, origem] of [['n', 'sprites/pokemon'], ['s', 'sprites/pokemon/shiny']]) {
  fs.mkdirSync(`public/p/${destino}`, { recursive: true });
  for (let i = 1; i <= ULTIMO; i++) {
    const de = [`${origem}/${i}.png`, `sprites/pokemon/${i}.png`].map((x) => path.join(pasta, x)).find((x) => fs.existsSync(x));
    if (de) fs.copyFileSync(de, `public/p/${destino}/${i}.png`);
  }
}
fs.rmSync(pasta, { recursive: true, force: true });
// Nome -> número, para achar o desenho de um shiny que escapou (o jogo só manda o nome).
const r = await fetch(NOMES);
if (!r.ok) throw new Error(`Lista de nomes: ${r.status}`);
const especies = {};
for (const linha of (await r.text()).split('\n').slice(1)) {
  const [id, nome] = linha.split(',');
  if (/^[a-z0-9-]+$/.test(nome ?? '') && Number(id) <= ULTIMO) especies[nome.replaceAll('-', '')] = Number(id);
}
if (Object.keys(especies).length !== ULTIMO) throw new Error('A lista de nomes veio incompleta.');
fs.writeFileSync('public/especies.js', `export const ESPECIES = ${JSON.stringify(especies)};\n`);

// O ícone do app: uma bola desenhada em quadradinhos, nas cores do jogo.
const GRADE = 20;
function bola(x, y, raio) {
  const [a, b] = [x, y].map((v) => (Math.floor(v / 100 * GRADE) + 0.5) - GRADE / 2);
  const d = Math.hypot(a, b);
  if (d > raio) return null;
  if (d > raio - 1.1 || (Math.abs(b) < 1 && d > 1.6) || (d > 1.6 && d < 2.9)) return 'linha';
  if (d <= 1.6) return 'luz';
  if (b < 0) return a < -1.5 && b < -3 && d < raio - 2 && d > raio - 4 ? 'luz' : 'cima';
  return a > 2 && d > raio - 2.6 ? 'sombra' : 'baixo';
}
const COR = { linha: [51, 16, 30, 255], luz: [255, 247, 208, 255], cima: [240, 118, 50, 255], baixo: [255, 246, 239, 255], sombra: [223, 190, 190, 255] };
const icone = (x, y) => COR[bola(x, y, 7)] ?? ((Math.floor(x / 25) + Math.floor(y / 25)) % 2 ? [141, 73, 184, 255] : [160, 84, 200, 255]);
const solta = (x, y) => COR[bola(x, y, 9.6)] ?? [0, 0, 0, 0];
const sinal = (x, y) => { const c = bola(x, y, 9.6); return [255, 255, 255, c && c !== 'linha' ? 255 : 0]; };

function crc(b) {
  let c = -1;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); }
  return ~c >>> 0;
}
function bloco(tipo, dados) {
  const corpo = Buffer.concat([Buffer.from(tipo), dados]);
  const b = Buffer.alloc(corpo.length + 8);
  b.writeUInt32BE(dados.length);
  corpo.copy(b, 4);
  b.writeUInt32BE(crc(corpo), corpo.length + 4);
  return b;
}
function desenhar(nome, n, cor) {
  const linhas = Buffer.alloc(n * (n * 4 + 1));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const soma = [0, 0, 0, 0];
    for (let s = 0; s < 9; s++) cor((x + (s % 3 + 0.5) / 3) * 100 / n, (y + (Math.floor(s / 3) + 0.5) / 3) * 100 / n).forEach((v, i) => { soma[i] += v; });
    soma.forEach((v, i) => { linhas[y * (n * 4 + 1) + 1 + x * 4 + i] = Math.round(v / 9); });
  }
  const cab = Buffer.alloc(13);
  cab.writeUInt32BE(n, 0);
  cab.writeUInt32BE(n, 4);
  cab.set([8, 6, 0, 0, 0], 8);
  fs.writeFileSync(`public/${nome}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco('IHDR', cab), bloco('IDAT', deflateSync(linhas, { level: 9 })), bloco('IEND', Buffer.alloc(0))]));
}
for (const n of [180, 192, 512]) desenhar(`icone-${n}`, n, icone);
desenhar('sinal', 96, sinal);
desenhar('bola', 80, solta);
