// Regra inegociável: nenhum dado do usuário sai do aparelho. Estes testes varrem o código do app (não o pdf.js em vendor/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const ler = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = ler('index.html');
const codigo = readdirSync(new URL('../src', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => [`src/${f}`, ler(`src/${f}`)]);
const sw = ler('sw.js');

const PROIBIDOS = [
  [/\bfetch\s*\(/, 'fetch'], [/XMLHttpRequest/, 'XMLHttpRequest'], [/WebSocket/, 'WebSocket'], [/EventSource/, 'EventSource'],
  [/sendBeacon/, 'sendBeacon'], [/new\s+Image\s*\(/, 'new Image'], [/importScripts/, 'importScripts'],
  [/new\s+(Shared)?Worker\s*\(/, 'Worker'], [/workerSrc/, 'workerSrc (usar o pdf.js sem Worker)'],
  [/https?:\/\//, 'URL externa'], [/console\.(log|debug|info)/, 'console.log'],
  [/location\.(hash|search)|history\.(push|replace)State|navigator\.share/, 'dados em URL ou compartilhamento'],
  [/localStorage|sessionStorage|document\.cookie/, 'armazenamento fora do IndexedDB'],
];

test('CSP da página bloqueia rede e conteúdo externo', () => {
  const csp = html.match(/Content-Security-Policy"\s+content="([^"]+)"/)?.[1] ?? '';
  for (const d of ["default-src 'self'", "connect-src 'none'", "object-src 'none'", "frame-src 'none'", "form-action 'none'"]) {
    assert.ok(csp.includes(d), `CSP sem ${d}`);
  }
  assert.ok(!/unsafe-/.test(csp), 'CSP não pode ter unsafe-*');
});

test('index.html não carrega nada externo nem inline', () => {
  assert.ok(!/(src|href)="(https?:)?\/\//.test(html), 'recurso externo');
  assert.ok(!/<iframe|<img[^>]+src="http/i.test(html), 'iframe ou imagem externa');
  assert.ok(!/<script(?![^>]*\bsrc=)/.test(html), 'script inline');
  assert.ok(!/\sstyle=|\son[a-z]+=/.test(html), 'style ou evento inline');
});

for (const [arquivo, texto] of codigo) {
  test(`${arquivo} sem chamadas de rede ou vazamento`, () => {
    for (const [re, nome] of PROIBIDOS) assert.ok(!re.test(texto), `${arquivo} usa ${nome}`);
  });
}

test('pdf.js roda na página (sem Worker), sob a CSP', () => {
  assert.match(ler('src/pdf.js'), /globalThis\.pdfjsWorker/);
});

test('service worker só toca em GET da própria origem e só no próprio fetch(e.request)', () => {
  assert.match(sw, /u\.origin !== location\.origin\) return/);
  assert.match(sw, /e\.request\.method !== 'GET'/);
  const chamadas = sw.match(/\bfetch\s*\([^)]*\)/g) ?? [];
  assert.ok(chamadas.length > 0 && chamadas.every((c) => c === 'fetch(e.request)'), `fetch inesperado: ${chamadas}`);
  for (const [re, nome] of PROIBIDOS.filter(([, n]) => !['fetch', 'console.log'].includes(n))) assert.ok(!re.test(sw), `sw.js usa ${nome}`);
  assert.ok(!/indexedDB/i.test(sw.replace(/\/\/.*$/gm, '')), 'sw.js não deve tocar nos dados'); // ignora comentários
});

test('manifest não compartilha dados', () => {
  assert.ok(!('share_target' in JSON.parse(ler('manifest.webmanifest'))));
});

test('dados reais não vão para o repositório (.gitignore)', () => {
  const g = ler('.gitignore');
  for (const p of ['extratos/', '*.pdf', 'backup*.json']) assert.ok(g.includes(p), `.gitignore sem ${p}`);
});

test('precache do service worker lista arquivos que existem', () => {
  const lista = [...sw.matchAll(/'([^']+\.(?:js|mjs|css|html|webmanifest|png))'/g)].map((m) => m[1]);
  assert.ok(lista.length > 10);
  for (const [f] of codigo) assert.ok(lista.includes(f), `${f} falta na lista ARQUIVOS do sw.js (offline quebraria)`);
  for (const f of lista) assert.doesNotThrow(() => readFileSync(new URL(`../${f}`, import.meta.url)), `falta ${f}`);
});
