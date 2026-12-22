// Aparência do painel, num script para valer também dentro da janela do jogo.
globalThis.PAINEL_CSS = `
.painel {
  --fundo: #241722; --cartao: #33202b; --linha: #914850; --texto: #fff6ef; --suave: #dcbcc2;
  --ouro: #ffe07a; --verde: #6fd08a; --coral: #ff9a85;
}
.painel, .painel * { box-sizing: border-box; }
.painel { margin: 0 auto; max-width: 480px; min-height: 100%; padding: 16px; background: var(--fundo); color: var(--texto); font: 16px/1.45 system-ui, sans-serif; }
h1, h2, h3, p { margin: 0; }
h1 { font-size: 22px; line-height: 1.2; overflow-wrap: anywhere; }
h2 { font-size: 17px; margin: 28px 0 10px; }
h3 { font-size: 17px; overflow-wrap: anywhere; }
a { color: var(--ouro); }
[hidden] { display: none !important; }
header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
header > div { min-width: 0; }
select, button { font: inherit; color: var(--texto); background: var(--cartao); border: 1px solid var(--linha); border-radius: 10px; padding: 10px 12px; min-height: 44px; }
button { cursor: pointer; }
:focus-visible { outline: 3px solid var(--ouro); outline-offset: 2px; }
.situacao { color: var(--suave); font-size: 14px; }
.situacao::before { content: ''; display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--coral); margin-right: 7px; }
.situacao.ok::before { background: var(--verde); }
.faixa { background: var(--ouro); color: #2a2100; padding: 10px 12px; border-radius: 10px; margin-top: 14px; font-size: 14px; }
.faixa button { all: unset; cursor: pointer; text-decoration: underline; font-weight: 600; }
.periodos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 18px 0 14px; }
.periodos button { padding: 8px; }
.periodos [aria-pressed="true"] { background: var(--texto); color: var(--fundo); font-weight: 600; }
.placar { background: var(--cartao); border-radius: 18px; padding: 18px; }
.placar .vistos { display: flex; align-items: baseline; gap: 10px; }
.placar .vistos b { font-size: 60px; line-height: 1; color: var(--ouro); font-variant-numeric: tabular-nums; }
.barra { display: flex; gap: 3px; height: 12px; margin: 16px 0 10px; }
.barra i { border-radius: 4px; background: var(--linha); flex: 1 1 0; }
.barra .pegos { background: var(--verde); }
.barra .fora { background: var(--coral); }
.legenda { display: flex; justify-content: space-between; gap: 12px; }
.legenda .v { color: var(--verde); } .legenda .c { color: var(--coral); }
.numeros { display: grid; grid-template-columns: 1fr 1fr; margin: 18px 0 0; }
.numeros div { padding: 10px 0; border-top: 1px solid var(--linha); }
.numeros dt { color: var(--suave); font-size: 14px; }
.numeros dd { margin: 0; font-size: 21px; font-weight: 600; font-variant-numeric: tabular-nums; }
.shiny { background: var(--cartao); border-radius: 14px; padding: 14px; margin-bottom: 10px; }
.shiny .topo { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
.shiny .topo span { color: var(--suave); font-size: 14px; white-space: nowrap; }
.dados { color: var(--suave); font-size: 14px; margin-top: 2px; }
.ivs { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin: 14px 0; padding: 0; list-style: none; font-size: 13px; text-align: center; }
.ivs meter { display: block; width: 100%; height: 8px; margin: 4px 0; }
.ivs span { color: var(--suave); }
.valor { border-top: 1px solid var(--linha); padding-top: 12px; }
.valor b { color: var(--ouro); font-size: 21px; }
.valor p { color: var(--suave); font-size: 14px; }
.lista { list-style: none; margin: 0; padding: 0; }
.lista li { display: flex; justify-content: space-between; gap: 14px; padding: 9px 0; border-top: 1px solid var(--linha); }
.lista span:first-child { overflow-wrap: anywhere; }
.lista span:last-child { color: var(--suave); white-space: nowrap; font-variant-numeric: tabular-nums; }
.vazio { color: var(--suave); }
.inicio { background: var(--cartao); border-radius: 14px; padding: 18px; margin-top: 18px; }
.inicio ol { padding-left: 20px; margin: 10px 0; }
footer { margin-top: 36px; border-top: 1px solid var(--linha); padding: 16px 0; color: var(--suave); font-size: 14px; }
footer button { margin: 12px 6px 0 0; font-size: 14px; }
.aviso { min-height: 22px; margin-top: 10px; color: var(--texto); }
.codigo { width: 100%; font: inherit; color: var(--texto); background: var(--fundo); border: 1px solid var(--linha); border-radius: 10px; padding: 10px 12px; min-height: 44px; margin-top: 10px; }
.manual { width: 100%; height: 120px; margin-top: 10px; background: var(--fundo); color: var(--texto); border: 1px solid var(--linha); }
`;
