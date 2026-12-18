import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExtrato } from '../src/parser.js';
import { criarCategorizador, REGRAS_PADRAO } from '../src/categorias.js';
import { serieMensal } from '../src/dash.js';
import { escala, graficoColunas } from '../src/graficos.js';

const txs = parseExtrato(readFileSync(new URL('./fixtures/extrato-ficticio-2026-01-janeiro.md', import.meta.url), 'utf8')).transacoes;
const base = { rotulos: ['jan/26', 'fev/26'], meses: ['2026-01', '2026-02'], descricao: 'x' };
const semNaN = (svg) => assert.ok(!/NaN|undefined|Infinity/.test(svg), svg.match(/.{0,40}(NaN|undefined|Infinity).{0,40}/)?.[0]);

test('escala: passos redondos, inclui o zero e aceita tudo zero', () => {
  assert.deepEqual(escala(0, 336300).ticks, [0, 200000, 400000]);
  const neg = escala(-50000, 120000);
  assert.ok(neg.lo <= -50000 && neg.hi >= 120000 && neg.ticks.includes(0));
  const zero = escala(0, 0);
  assert.ok(zero.hi > zero.lo && zero.ticks.length >= 2);
});

test('colunas agrupadas: uma coluna por série e mês, alvo de toque por mês', () => {
  const svg = graficoColunas({ ...base, series: [{ nome: 'A', classe: 's1', valores: [100, 200] }, { nome: 'B', classe: 's2', valores: [50, 0] }], sel: 0 });
  assert.equal((svg.match(/<path class="b/g) || []).length, 3); // o valor 0 não desenha coluna
  assert.equal((svg.match(/class="hit"/g) || []).length, 2);
  assert.equal((svg.match(/class="sel"/g) || []).length, 1);
  semNaN(svg);
});

test('valores negativos descem do zero e usam a cor de negativo', () => {
  const svg = graficoColunas({ ...base, series: [{ nome: 'S', classe: 's1', classeNeg: 'negativo', valores: [300, -200] }] });
  assert.match(svg, /class="b s1"/);
  assert.match(svg, /class="b negativo"/);
  semNaN(svg);
});

test('empilhado: segmentos com a cor da categoria, só valores positivos', () => {
  const svg = graficoColunas({ ...base, empilhado: true, series: [{ nome: 'A', classe: 's1', valores: [100, 0] }, { nome: 'B', classe: 's2', valores: [50, 80] }] });
  assert.equal((svg.match(/seg/g) || []).length, 3);
  semNaN(svg);
});

test('mês único e dados todos zero não quebram', () => {
  semNaN(graficoColunas({ rotulos: ['jan/26'], meses: ['2026-01'], descricao: '', series: [{ nome: 'A', classe: 's1', valores: [0] }] }));
  semNaN(graficoColunas({ rotulos: ['jan/26'], meses: ['2026-01'], descricao: '', empilhado: true, series: [{ nome: 'A', classe: 's1', valores: [123456] }] }));
});

test('serieMensal: totais batem e a cor segue a categoria', () => {
  const s = serieMensal(txs, criarCategorizador());
  assert.deepEqual(s.meses, ['2026-01']);
  assert.equal(s.jurosIof[0], 16300);
  assert.equal(s.categorias.reduce((a, c) => a + c.valores[0], 0), s.gastos[0]);
  assert.equal(s.categorias[0].classe, 's1');
  assert.equal(s.categorias.at(-1).nome, 'Sem categoria'); // neutro, por último
});

test('serieMensal: com mais de 6 categorias, o resto vira "Outras"', () => {
  const regras = [...REGRAS_PADRAO, ['PADARIA', 'Padaria'], ['LOJA', 'Lojas'], ['RESTAURANTE', 'Restaurantes'], ['ESCOLA', 'Escola']];
  const s = serieMensal(txs, criarCategorizador(regras));
  assert.ok(s.categorias.some((c) => c.nome === 'Outras' && c.classe === 'neutro2'));
  assert.equal(s.categorias.filter((c) => /^s\d$/.test(c.classe)).length, 6);
});

test('graficoLinha: uma linha por mês, parte negativa em cor própria, sem NaN', async () => {
  const { graficoLinha } = await import('../src/graficos.js');
  const { saldoNoMes } = await import('../src/dash.js');
  const tx = (mes, data, valor) => ({ id: data + valor, mes, data, tipo: 'PIX ENVIADO', descricao: 'PIX', favorecido: 'X', doc: '1', valor });
  const L = saldoNoMes([tx('2026-02', '2026-01-30', 1000), tx('2026-02', '2026-02-02', -1500), tx('2026-03', '2026-02-27', 500)]);
  const svg = graficoLinha({ ...L, sel: 0, rotulos: ['fev/26', 'mar/26'] });
  assert.equal((svg.match(/<polyline class="ln s1"/g) || []).length, 2);
  assert.equal((svg.match(/<polyline class="ln negativo"/g) || []).length, 2);
  semNaN(svg);
});
