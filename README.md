# Painel de caça

Acompanha no celular várias contas do pokeidle.io: abates, shinys, capturas, drops e valor em gemas. Projeto pessoal, sem ligação com a equipe do jogo.

## Como funciona

1. **Extensão** (`extensao/`, Manifest V3): lê as mensagens que o jogo já recebe na página. Não clica, não joga e não manda nada ao jogo.
2. **Servidor** (`app/api`, `app/lib`): função na Vercel que recebe o resumo de cada conta e guarda cifrado (AES-256-GCM) em um Redis da Upstash.
3. **App do celular** (`app/public`): PWA em JavaScript puro, com login próprio e notificações Web Push.

A extensão não lê o token de login do jogo (`localStorage['sessao']`). Ela lê só `sessao-hunt:<nick>` e `capturas-hist:<nick>`.

## Onde olhar primeiro

| Arquivo | O que faz |
| --- | --- |
| `extensao/leitor.js` | lê o jogo dentro da página |
| `extensao/nucleo.js` | faz as contas |
| `extensao/fundo.js` | guarda e envia o resumo |
| `app/lib/acesso.js` | login, sessões e limite de tentativas |
| `app/lib/cofre.js` | banco e criptografia |
| `app/lib/limpar.js` | lista do que o servidor aceita receber |
| `app/api/[acao].js` | rotas |

## Para rodar o seu

- Publique a pasta `app/` na Vercel e ligue um Redis da Upstash.
- Variáveis de ambiente: `SEGREDO_DO_PAINEL` (32 caracteres ou mais, aleatório), `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
- Troque `seu-painel.vercel.app` pelo seu endereço em `extensao/fundo.js` (aparece duas vezes, uma delas com `\.`) e em `extensao/manifest.json`.
- Os desenhos dos Pokémon são baixados do PokeAPI/sprites por `construir.mjs` durante a publicação.

Nenhuma chave está neste código. As senhas em `testes/` são inventadas.

## Testes

`node --test testes/nucleo.test.mjs` roda sem instalar nada. Os outros precisam de `npm install` em `app/` e de um certificado local, passado em `CHAVE` e `CERT`.
