import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExtrato } from '../src/parser.js';
import { criarCategorizador } from '../src/categorias.js';
const categoria = criarCategorizador();
import * as D from '../src/dash.js';

const txs = parseExtrato(readFileSync(new URL('./fixtures/extrato-ficticio-2026-01-janeiro.md', import.meta.url), 'utf8')).transacoes;

test('resumo do mês fecha com os saldos do extrato', () => {
  const r = D.resumo(txs, '2026-01');
  assert.equal(r.saldo, -72215 + 120000);
  assert.equal(r.entradas, 14900 + 1400 + 320000);
  assert.equal(r.entradas - r.saidas, r.saldo);
});

test('Juros + IOF somam juros e IOF; fatura fica fora dos gastos', () => {
  const r = D.resumo(txs, '2026-01');
  assert.equal(r.jurosIof, 15000 + 500 + 800);
  assert.equal(r.fatura, 18000);
  assert.equal(r.gastos, r.saidas - 18000);
});

test('categorias por palavra-chave e sem categoria para PIX de pessoas', () => {
  const c = Object.fromEntries(D.gastosPorCategoria(txs, '2026-01', categoria).map((x) => [x.categoria, x.total]));
  assert.equal(c['Juros e tarifas'], 16300);
  assert.equal(c['Delivery'], 4897 + 5666);
  assert.equal(c['Assinaturas'], 2790 + 4490);
  assert.equal(c['Contas'], 9990 + 2915);
  assert.ok(c['Sem categoria'] > 0);
  assert.equal(categoria({ favorecido: 'Ana Paula Lima Souza', descricao: 'PIX ENVIADO' }), 'Sem categoria');
});

test('soma das categorias = gastos do mês (sem a fatura)', () => {
  const total = D.gastosPorCategoria(txs, '2026-01', categoria).reduce((a, x) => a + x.total, 0);
  assert.equal(total, D.resumo(txs, '2026-01').gastos);
});

test('maiores gastos ordenados e sem fatura', () => {
  const m = D.maioresGastos(txs, '2026-01', 3);
  assert.equal(m[0].valor, -55433);
  assert.ok(m.every((t) => !D.ehFatura(t)));
});
