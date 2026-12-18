# Meu caixa

Dashboard financeiro pessoal (PWA para Android) a partir do Extrato Consolidado Santander PF.
Sem backend: tudo roda e fica no aparelho (IndexedDB). Funciona offline e instala no Chrome.

## Regra inegociável: privacidade
Dados financeiros e pessoais nunca saem do celular.
- CSP na `index.html` com `connect-src 'none'`: a página não abre conexão nenhuma.
- Sem `fetch`, XHR, WebSocket, analytics, CDN, `console.log` de dados. O `test/privacidade.test.js` varre o código para garantir.
- O service worker (`sw.js`) guarda em cache só os arquivos do app, nunca os dados.
- O repositório e o site são públicos: só código vai para o Git. Extratos reais ficam fora (`.gitignore`). Os exemplos de `test/fixtures` são fictícios.
- O backup JSON (aba Dados) é só um arquivo local e tem todos os lançamentos em texto puro.
- IndexedDB é por endereço (`usuario.github.io`): não publique outro site com JS no mesmo usuário do GitHub Pages.

## Como funciona
- `src/parser.js`: lê só "Conta Corrente > Movimentação", confere os saldos, gera ids estáveis (importar de novo não duplica).
- `src/pdf.js`: texto do PDF com o pdf.js em `vendor/pdfjs` (6.5.438, Apache-2.0, sem Worker para ficar sob a CSP).
- `src/categorias.js`, `src/dash.js`, `src/backup.js`, `src/store.js`, `src/app.js`: categorias, contas do painel, backup, IndexedDB e tela.

## Testes
```
npm test                                   # unitários e varredura de privacidade (Node 22+, sem dependências)
NODE_PATH=$(npm root -g) npm run e2e       # navegador: importa PDF offline e exige zero requisições externas (precisa do Playwright)
python3 test/fixtures/gerar_pdf.py         # regenera o PDF fictício (precisa de reportlab)
```

## Publicar (GitHub Pages)
O workflow `.github/workflows/pages.yml` roda os testes e publica só `index.html`, `manifest`, `sw.js`, `css`, `src`, `vendor` e `icons` quando há push na `main`.
Em Settings → Pages, deixe o Source em "GitHub Actions". Arquivo novo em `src/` precisa entrar na lista `ARQUIVOS` do `sw.js` (um teste avisa).
