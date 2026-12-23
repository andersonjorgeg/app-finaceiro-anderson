const { chromium, devices } = require('playwright');
// Teste de ponta a ponta (navegador). Uso: npm run e2e  (precisa do Playwright instalado globalmente: NODE_PATH=$(npm root -g))
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const RAIZ = path.join(__dirname, '..');
const SP = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-'));
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.css': 'text/css', '.json': 'application/json' };
const servidor = http.createServer((q, r) => {
  const f = path.join(RAIZ, q.url === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(RAIZ) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f));
});
const assert = require('assert');
(async () => {
  await new Promise((ok) => servidor.listen(8765, ok));
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'], acceptDownloads: true });
  const p = await ctx.newPage();
  const erros = [], ext = [];
  p.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  p.on('pageerror', (e) => erros.push(String(e)));
  p.on('request', (r) => { if (!r.url().startsWith('http://localhost:8765')) ext.push(r.url()); });
  await p.goto('http://localhost:8765/index.html');
  await p.setInputFiles('#arquivo', path.join(RAIZ, 'test/fixtures/extrato-ficticio-2026-01-janeiro.md'));
  await p.waitForSelector('#painel:not([hidden])');
  const cat = async (nome) => (await p.locator('#categorias summary', { hasText: nome }).first().textContent().catch(() => null));
  assert(await cat('Sem categoria'), 'tem sem categoria');

  // atribuir Ana Paula -> categoria nova "Família" (prompt)
  await p.click('.abas [data-aba=cats]');
  p.once('dialog', (d) => d.accept('Família'));
  await p.selectOption('#sem select[data-chave="ANA PAULA LIMA SOUZA"]', '__nova');
  await p.waitForFunction(() => !document.querySelector('#sem select[data-chave="ANA PAULA LIMA SOUZA"]'));
  // atribuir Marcos Vinicius Pires -> categoria existente
  await p.selectOption('#sem select[data-chave="MARCOS VINICIUS PIRES"]', 'Família');
  // nova regra PADARIA -> Padaria
  await p.fill('#kw', 'padaria'); await p.fill('#catnome', 'Padaria'); await p.click('#nova-regra button');
  await p.screenshot({ path: `${SP}/cats.png`, fullPage: true });
  await p.click('.abas [data-aba=painel]');
  console.log('Família:', (await cat('Família')).replace(/\s+/g, ' '), '| Padaria:', (await cat('Padaria')).replace(/\s+/g, ' '));
  assert(/R\$\s?140,00/.test(await cat("Família")), "Família = 78 + 62");

  // persistência após reload
  await p.reload(); await p.waitForSelector('#painel:not([hidden])');
  assert(await cat('Família') && await cat('Padaria'), 'persistiu');

  // abrir a categoria no Painel e mudar só um lançamento (os outros do mesmo favorecido ficam)
  await p.click('#categorias summary:has-text("Família")');
  const antes = await cat('Família');
  await p.selectOption('#categorias details[data-cat="Família"] li:has-text("Marcos Vinicius Pires") select >> nth=0', 'Padaria');
  await p.waitForFunction(() => document.querySelector('#categorias details[data-cat="Padaria"] li small')?.textContent.includes('só este'));
  assert(await cat('Família') !== antes, 'Família mudou');
  await p.screenshot({ path: `${SP}/painel-cat.png`, fullPage: true });
  // "Aplicar a todos" e depois "Desfazer"
  await p.click('#toast-extra');
  await p.waitForFunction(() => /Todos de/.test(document.getElementById('toast-txt').textContent));
  assert(/R\$\s?78,00/.test(await cat('Família')), 'Família ficou só com a Ana');
  await p.click('#toast-desfazer');
  await p.waitForFunction(() => document.querySelector('#categorias details[data-cat="Família"] li:has(b)') !== null);

  // mandar um lançamento para o mês seguinte e voltar
  const mes0 = await p.inputValue('#mes');
  const mv = p.locator('#categorias details[data-cat="Família"] .mover').first();
  await mv.scrollIntoViewIfNeeded();
  const cx = await mv.evaluate((el) => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.x + 10, r.y + r.height / 2); return t === el; });
  assert(cx, 'o seletor de categoria não pode cobrir o link de mês');
  await mv.dispatchEvent('click');
  await p.waitForFunction((m) => document.querySelector('#mes').value !== m || document.querySelector('#toast-txt').textContent.startsWith('Agora conta em'), mes0);
  assert((await p.textContent('#toast-txt')).startsWith('Agora conta em'), 'lançamento movido de mês');
  await p.click('#toast-desfazer');

  // exportar
  await p.click('.abas [data-aba=dados]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportar')]);
  const arq = `${SP}/${dl.suggestedFilename()}`; await dl.saveAs(arq);
  console.log('backup:', dl.suggestedFilename(), require('fs').statSync(arq).size, 'bytes');

  // apagar mês
  p.once('dialog', (d) => d.accept());
  await p.click('#apagar-mes');
  await p.waitForSelector('#vazio:not([hidden])', { state: 'attached' }).catch(() => {});
  await p.click('.abas [data-aba=painel]');
  assert(await p.locator('#vazio').isVisible(), 'vazio após apagar');

  // restaurar backup
  await p.click('.abas [data-aba=dados]');
  await p.setInputFiles('#backup-arq', arq);
  await p.waitForFunction(() => /restaurado/.test(document.getElementById('dados-msg').textContent));
  await p.click('.abas [data-aba=painel]');
  assert(await cat('Família') && await cat('Padaria'), 'restaurado com categorias');
  assert.equal(await p.locator('#lista li').count(), 42); // janeiro financeiro: as 9 de 30/01 em diante são de fevereiro

  // backup inválido
  await p.click('.abas [data-aba=dados]');
  require('fs').writeFileSync(`${SP}/ruim.json`, '{"versao":1,"transacoes":[{"x":1}],"regras":[],"memo":{}}');
  await p.setInputFiles('#backup-arq', `${SP}/ruim.json`);
  await p.waitForFunction(() => /inválidas/.test(document.getElementById('dados-msg').textContent));
  await p.screenshot({ path: `${SP}/dados.png` });
  console.log('erros:', erros, 'externas:', ext);
  assert.deepEqual(erros, []); assert.deepEqual(ext, []);

  // --- Dashboard: gráficos mês a mês (2 meses; o segundo é o mesmo extrato fictício com as datas movidas para fevereiro) ---
  const fev = path.join(SP, 'fevereiro.md');
  fs.writeFileSync(fev, fs.readFileSync(path.join(RAIZ, 'test/fixtures/extrato-ficticio-2026-01-janeiro.md'), 'utf8').replace(/janeiro\/2026/g, 'fevereiro/2026').replace(/\b30\/01\b/g, '27/02').replace(/\b29\/01\b/g, '26/02').replace(/(\d\d)\/01\b/g, '$1/02'));
  const ctx3 = await b.newContext({ ...devices['Pixel 7'] });
  const g = await ctx3.newPage();
  const errosG = [];
  g.on('console', (m) => ['error', 'warning'].includes(m.type()) && errosG.push(m.text()));
  g.on('pageerror', (e) => errosG.push(String(e)));
  await g.goto('http://localhost:8765/index.html');
  await g.setInputFiles('#arquivo', [path.join(RAIZ, 'test/fixtures/extrato-ficticio-2026-01-janeiro.md'), fev]);
  await g.waitForSelector('#painel:not([hidden])');
  assert.equal(await g.locator('#mes option').count(), 3, 'jan, fev e mar (financeiros)');
  assert(/parcial/.test(await g.locator('#mes option').first().textContent()), 'mês incompleto avisa');
  await g.click('.abas [data-aba=graficos]');
  assert.equal(await g.locator('#graficos svg.plot').count(), 5, '5 gráficos (4 de colunas + 1 de linha)');
  assert.equal(await g.locator('#graficos .hit').count(), 12, '3 meses x 4 gráficos');
  assert.equal(await g.locator('#graficos details').count(), 5, 'tabela de dados em cada gráfico');
  assert.equal(await g.inputValue('#mes'), '2026-02', 'abre no mês mais recente');
  await g.locator('#graficos .hit').first().dispatchEvent('click');
  assert.equal(await g.inputValue('#mes'), '2026-01', 'tocar no mês seleciona o mês');
  assert(/janeiro\/2026/.test(await g.locator('#graficos .dica').first().textContent()), 'texto do mês tocado');
  await g.screenshot({ path: `${SP}/dashboard.png`, fullPage: true });
  // início do mês: ajuste manual muda a divisão e "Auto" desfaz
  await g.click('.abas [data-aba=painel]');
  assert.equal(await g.locator('#lista li').count(), 42, 'janeiro financeiro');
  await g.click('.abas [data-aba=dados]');
  assert.equal(await g.locator('#mes-inicios input[type=date]').count(), 2, 'um início por extrato');
  await g.fill('#mes-inicios input[data-ym="2026-01"]', '2026-01-28');
  await g.click('.abas [data-aba=painel]');
  assert.equal(await g.locator('#lista li').count(), 38, 'com início em 28/01 saem 4 transações de janeiro (2 do dia 28 e 2 do 29)');
  await g.click('.abas [data-aba=dados]');
  await g.click('#mes-inicios [data-auto="2026-01"]');
  await g.click('.abas [data-aba=painel]');
  assert.equal(await g.locator('#lista li').count(), 42, 'Auto volta ao salário');
  console.log('dashboard OK | logs:', errosG);
  assert.deepEqual(errosG, []);

  // --- PDF + offline + privacidade (contexto novo, só para este teste) ---
  const ctx2 = await b.newContext({ ...devices['Pixel 7'] });
  const reqs = [], logs = [];
  ctx2.on('request', (r) => { if (!r.url().startsWith('http://localhost:8765')) reqs.push(r.url()); }); // inclui service worker
  const q = await ctx2.newPage();
  q.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`${m.type()}: ${m.text()}`));
  q.on('pageerror', (e) => logs.push(String(e)));
  await q.goto('http://localhost:8765/index.html');
  await q.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  for (const u of ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png']) {
    assert((await q.request.get('http://localhost:8765/' + u)).ok(), 'falta ' + u);
  }
  await ctx2.setOffline(true);
  await q.reload();
  await q.setInputFiles('#arquivo', path.join(RAIZ, 'test/fixtures/extrato-ficticio-2026-01-janeiro.pdf'));
  await q.waitForSelector('#painel:not([hidden])', { timeout: 30000 });
  assert.equal(await q.locator('#lista li').count(), 42, 'PDF deu as mesmas 42 de janeiro');
  assert.equal(await q.locator('#avisos .aviso').count(), 0, 'PDF sem avisos (saldo confere)');
  assert(/1\.885,94/.test(await q.locator('#saldo').textContent()), 'saldo de janeiro (financeiro) via PDF');
  assert.equal(q.workers().length, 0, 'pdf.js sem Worker');
  console.log('PDF offline OK | logs:', logs, '| externas:', reqs);
  assert.deepEqual(reqs, []); assert.deepEqual(logs, []);
  await b.close(); servidor.close(); console.log('e2e OK');
})().catch((e) => { console.error('FALHOU', e.message); process.exit(1); });
