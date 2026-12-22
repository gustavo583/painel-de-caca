// Quatro contas isoladas, como no IdleDeck: cada uma com sua partição e sua cópia da extensão.
// Uso: electron testes/quatro-contas.cjs <chave.pem> <cert.pem>
const { app, BrowserWindow, session } = require('electron');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { pasta, abrir } = require('./copia.cjs');
const assert = require('node:assert/strict');
const { WebSocketServer } = require('ws');
const [chave, cert] = process.argv.slice(-2);
const PORTA = 18444;
app.commandLine.appendSwitch('host-resolver-rules', `MAP pokeidle.io 127.0.0.1:${PORTA}${process.env.APP_PORTA ? `,MAP seu-painel.vercel.app 127.0.0.1:${process.env.APP_PORTA}` : ''}`);
app.setPath('userData', fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'quatro-'))); // perfil novo a cada teste
app.commandLine.appendSwitch('ignore-certificate-errors');
app.commandLine.appendSwitch('no-proxy-server');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.error('FALHOU: tempo esgotado'); app.exit(1); }, 90000);
app.whenReady().then(async () => {
  const jogos = {};
  const recebidas = [];
  const srv = https.createServer({ key: fs.readFileSync(chave), cert: fs.readFileSync(cert) }, (q, r) => {
    r.setHeader('content-type', 'text/html');
    r.end(`<body><script>const c=location.search.slice(-1);localStorage.setItem('sessao','SEGREDO');if(c==='1'){localStorage.setItem('sessao-hunt:conta1',JSON.stringify({ms:60000,abates:12000,capturas:9,shiniesVistos:2,shinies:1,xpTreinador:500000,gold:700000}));localStorage.setItem('capturas-hist:conta1',JSON.stringify([{em:Date.now()-30000,id:77,nome:'Gengar',level:80,shiny:true,speciesId:94,potencia:1,ivs:{hp:1,atk:2,def:3,spAtk:4,spDef:5,speed:6}},{em:Date.now(),id:78,nome:'Rato',shiny:false}]))}const w=new WebSocket('wss://pokeidle.io/ws'+location.search);w.onopen=()=>w.send('ola')</script>`);
  });
  new WebSocketServer({ server: srv }).on('connection', (s, q) => { jogos[q.url.slice(-1)] = s; s.on('message', (m) => recebidas.push(String(m))); });
  await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
  const janelas = [];
  const paineis = [];
  const INICIAL = [null, [4, 'Charmander', 88000], [1, 'Bulbasaur', 212000], [7, 'Squirtle', 301000], [25, 'Pikachu', undefined]];
  for (let i = 1; i <= 4; i++) {
    const ses = session.fromPartition(`persist:slot-${i}`);
    await ses.clearStorageData();
    const ext = await ses.extensions.loadExtension(pasta);
    // A 4ª fica escondida, como uma conta minimizada.
    const w = new BrowserWindow({ show: i < 4, webPreferences: { session: ses } });
    await w.loadURL(`https://pokeidle.io/app?c=${i}`);
    janelas.push(w);
    paineis.push(() => abrir(BrowserWindow, ses, ext));
  }
  while (recebidas.length < 4) await espera(50);
  for (let i = 1; i <= 4; i++) jogos[i].send(JSON.stringify({ t: 'welcome', estado: { cheio: true, nick: `Conta${i}`, level: i * 10, pokemons: [{ id: 500, speciesId: 19, nome: 'Rattata', level: 2 }, { id: 501, speciesId: INICIAL[i][0], nome: INICIAL[i][1], level: 50, starter: true, abatesInicial: INICIAL[i][2] }], pokedex: { 94: { k: 40000 * i, c: 10, sv: 3, sc: 1 }, 19: { k: 5, c: 1 } } } }));
  for (let i = 1; i <= 4; i++) jogos[i].send(JSON.stringify({ t: 'estado', estado: { dexMud: { 19: { k: 7, c: 1 } }, ...(i === 1 && { pkParcial: [{ id: 501, abatesInicial: 88012 }] }) } }));
  // 60 mensagens misturadas por conta, cada conta com um número diferente de abates.
  for (let n = 0; n < 60; n++) for (let i = 1; i <= 4; i++) jogos[i].send(JSON.stringify({ t: 'batalha', ev: Array.from({ length: i }, () => ({ k: 'morte', quem: 'selvagem', ouro: 1, xp: 1 })) }));
  jogos[2].send(JSON.stringify({ t: 'batalha', ev: [{ k: 'fugiu', nome: 'Onix', shiny: true }] }));
  await espera(6500);
  for (let i = 1; i <= 4; i++) {
    paineis[i - 1] = await paineis[i - 1]();
    const js = (c) => paineis[i - 1].webContents.executeJavaScript(c, true);
    await espera(900);
    const t = await js('document.body.textContent');
    assert.ok(t.includes(`Conta${i}`), `conta ${i} sem nome`);
    assert.ok(t.includes(`Abates${i === 1 ? '12.000' : 60 * i}Capturas`), `conta ${i}: ${t.slice(0, 200)}`);
    assert.ok(t.includes(i === 1 ? 'total40.007' : 'Abates da conta, total'), `conta ${i} sem total`);
    assert.ok(t.includes(i <= 2 ? '1 escapou' : '0 escaparam'), `conta ${i}: shiny misturado`);
    for (let o = 1; o <= 4; o++) if (o !== i) assert.ok(!t.includes(`Conta${o}`), 'contas misturadas');
    console.log(`Conta${i}: ${60 * i} abates, separada das outras`);
  }
  // Com o app ligado: cola o código em cada conta e depois captura um shiny em cada uma.
  if (process.env.CODIGO) {
    const shiny = (i) => ({ id: 900 + i, speciesId: 149, nome: 'Dragonite', level: 90 + i, shiny: true, quality: 1.1, potencia: 2, nota: 5 + i / 10, ivs: { hp: 20, atk: 30, def: 18, spAtk: 21, spDef: 15, speed: 27 } });
    for (let i = 1; i <= 4; i++) {
      const js = (c) => paineis[i - 1].webContents.executeJavaScript(c, true);
      const q = (s) => `[...document.querySelectorAll('${s}')]`;
      await js(`${q('input.codigo')}[0].value=${JSON.stringify(process.env.CODIGO)}; ${q('button')}.find((b)=>b.textContent==='Ligar ao celular').click()`);
      await espera(1500);
      jogos[i].send(JSON.stringify({ t: 'batalha', ev: [{ k: 'capturado', pokemon: shiny(i) }] }));
      jogos[i].send(JSON.stringify({ t: 'estado', estado: { pkMud: [shiny(i)] } }));
    }
    await espera(20000);
  }
  assert.deepEqual(recebidas, ['ola', 'ola', 'ola', 'ola']);
  console.log('OK: quatro contas');
  app.exit(0);
}).catch((e) => { console.error('FALHOU', e); app.exit(1); });
