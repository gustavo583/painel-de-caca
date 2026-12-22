// Jogo simulado: servidor local no lugar do pokeidle.io. Uso: node testes/navegador.mjs <chave.pem> <cert.pem> <pasta-de-imagens>
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { WebSocketServer } from 'ws';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [,, chave, cert, imagens] = process.argv;
const ext = createRequire(import.meta.url)('./copia.cjs').pasta;

const recebidas = [];
let jogo;
const pedidos = [];
const srv = https.createServer({ key: fs.readFileSync(chave), cert: fs.readFileSync(cert) }, (q, r) => {
  pedidos.push(q.url);
  r.setHeader('content-type', 'text/html');
  r.end(`<title>jogo</title><script>window.vistas=0;const w=new WebSocket('wss://pokeidle.io/ws');w.onopen=()=>w.send('{"t":"hello","token":"SEGREDO"}');w.onmessage=()=>vistas++;</script>`);
});
new WebSocketServer({ server: srv }).on('connection', (s) => { jogo = s; s.on('message', (m) => recebidas.push(String(m))); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'pk-')), {
  executablePath: '/usr/bin/google-chrome', headless: false, viewport: { width: 390, height: 844 },
  args: ['--headless=new', '--no-sandbox', '--no-proxy-server', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`,
    `--host-resolver-rules=MAP pokeidle.io 127.0.0.1:${srv.address().port}`, '--ignore-certificate-errors'],
});
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const id = new URL(sw.url()).host;
ctx.setDefaultTimeout(8000);
const erros = [];
const pg = await ctx.newPage();
pg.on('pageerror', (e) => erros.push(String(e)));
await pg.goto('https://pokeidle.io/app');
while (!recebidas.length) await pg.waitForTimeout(50);
const manda = (o) => jogo.send(JSON.stringify(o));
const ivs = { hp: 20, atk: 30, def: 18, spAtk: 21, spDef: 15, speed: 27 };
manda({ t: 'welcome', token: 'SEGREDO', itensNossos: [{ id: 5, nome: 'Fragmento' }], estado: { cheio: true, nick: 'Teste<img src=x>', level: 10, orbs: 50, email: 'segredo@x', pokemons: [{ id: 1, speciesId: 94, nome: 'Gengar', level: 90, shiny: true, potencia: 2, nota: 5, ivs }, { id: 2, shiny: false }] } });
for (let i = 0; i < 200; i++) manda({ t: 'batalha', ev: [{ k: 'morte', quem: 'selvagem', nome: 'Rato', ouro: 10, xp: 5, drops: i % 10 ? [] : [{ itemId: 5, qtd: 2 }] }] });
manda({ t: 'batalha', ev: [{ k: 'bola', sucesso: false, shiny: true }, { k: 'fugiu', nome: 'Onix', level: 40, shiny: true }] });
manda({ t: 'batalha', ev: [{ k: 'capturado', paraDepot: true, pokemon: { id: 3, speciesId: 149, nome: 'Dragonite', level: 100, shiny: true, quality: 1.1, potencia: 2, ivs } }] });
manda({ t: 'estado', estado: { level: 11, pkMud: [{ id: 3, speciesId: 149, nome: 'Dragonite', level: 100, shiny: true, quality: 1.1, potencia: 2, ivs, nota: 5.8 }] } });
manda({ t: 'market', aba: 'historicoGlobal', linhas: [5000, 5500, 6000, 6100, 7000].map((bruto, i) => ({ id: i, tipo: 'pokemon', moeda: 'orb', bruto, em: Date.now(), vendedor: 'FULANO', ficha: { speciesId: 149, shiny: true, nota: 5.7, level: 100, potencia: 2 } })) });
manda({ t: 'chat', texto: 'SEGREDO' });
jogo.send('isto não é json "t":"batalha"');
await pg.waitForTimeout(2500);

const painel = await ctx.newPage();
painel.on('pageerror', (e) => erros.push(String(e)));
painel.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
await painel.goto(`chrome-extension://${id}/painel.html`);
await painel.waitForTimeout(500);
const texto = await painel.innerText('body');
console.log(texto);
for (const t of ['Teste<img src=x>', 'Caçando agora', '2\nshinys vistos', '1 capturado', '1 escapou', 'Abates\n200', 'Shiny Onix escapou', 'Cerca de 6.000 gemas', '5.100', 'Fragmento', '40x', 'nota 5,8', 'Meus shinys (2)']) assert.ok(texto.includes(t), `faltou: ${t}`);
assert.equal(await painel.locator('img').count(), 0);
const guardado = JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null)));
for (const s of ['SEGREDO', 'segredo@x', 'FULANO']) assert.ok(!guardado.includes(s), `vazou ${s}`);
assert.deepEqual(recebidas, ['{"t":"hello","token":"SEGREDO"}'], 'a extensão mandou algo ao jogo');
assert.equal(await pg.evaluate(() => vistas), 207, 'o jogo deixou de receber mensagens');
for (const [nome, alvo] of [['fundo', sw], ['painel', painel]]) {
  const saiu = await alvo.evaluate(() => fetch('https://pokeidle.io/vazamento', { mode: 'no-cors' }).then(() => true, () => false));
  assert.equal(saiu, false, `${nome} conseguiu acessar a internet`);
}
assert.ok(!pedidos.includes('/vazamento'));
const semCsp = erros.filter((e) => !/Content Security Policy|violates|Fetch API/.test(e));
assert.deepEqual(semCsp, []);
await painel.click('text=Apagar dados do painel'); await painel.click('text=Apagar tudo?'); await painel.waitForTimeout(500);
assert.ok((await painel.innerText('main')).includes('Esperando o jogo'));
await painel.click('text=Ver o painel com');
await painel.waitForTimeout(300);
assert.ok(await painel.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem lateral');
await painel.screenshot({ path: path.join(imagens, 'painel-exemplo.png') });
await painel.screenshot({ path: path.join(imagens, 'painel-inteiro.png'), fullPage: true });
await ctx.close(); srv.close();
console.log('\nOK: navegador');
process.exit(0);
