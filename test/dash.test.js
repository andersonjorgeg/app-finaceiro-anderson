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

test('comparações: mês de comparação, variação, média e frase (fictício)', () => {
  const tx = (mes, valor) => ({ id: mes + valor, data: `${mes}-10`, tipo: 'PIX ENVIADO', descricao: 'PIX ENVIADO', favorecido: 'X', doc: '1', valor });
  const t = [tx('2026-01', -100), tx('2026-02', -200), tx('2026-03', -300), tx('2026-04', -400)];
  const catDe = () => 'Mercado';
  assert.equal(D.mesDeComparacao(t, '2026-03', new Set()), '2026-02');
  assert.equal(D.mesDeComparacao(t, '2026-03', new Set(['2026-02'])), null, 'mês parcial não compara');
  assert.equal(D.mesDeComparacao(t, '2026-06', new Set()), null);
  assert.equal(D.variacao(300, 200), 50);
  assert.equal(D.variacao(100, 0), null);
  assert.equal(D.mediaPorCategoria(t, '2026-04', catDe, new Set()).get('Mercado'), 200); // (100+200+300)/3
  assert.equal(D.mediaPorCategoria(t, '2026-02', catDe, new Set()).size, 0, 'só 1 mês antes: sem média');
  const f = (c) => `R$${c / 100}`;
  assert.equal(D.fraseResumo(300, 200, { categoria: 'Mercado', total: 300 }, f), 'Você gastou R$3, R$1 a mais que no mês anterior. Maior classificado: Mercado (R$3).');
  assert.equal(D.fraseResumo(300, null, { categoria: 'Mercado', total: 100 }, f, 46), 'Você gastou R$3. Maior classificado: Mercado (R$1); 46% ainda sem categoria.');
  assert.equal(D.fraseResumo(0, null, null, f), 'Nenhum gasto neste mês.');
});

test('gastosPorCategoria com fatura cria "Cartão de crédito" (fictício)', () => {
  const t = [
    { id: 'a', data: '2026-01-10', tipo: 'PIX ENVIADO', descricao: 'PIX ENVIADO', favorecido: 'X', doc: '1', valor: -1000 },
    { id: 'b', data: '2026-01-12', tipo: 'PAGAMENTO CARTAO CREDITO', descricao: 'PAGAMENTO CARTAO CREDITO', favorecido: '', doc: '2', valor: -4000 },
  ];
  const catDe = () => 'Mercado';
  assert.deepEqual(D.gastosPorCategoria(t, '2026-01', catDe), [{ categoria: 'Mercado', total: 1000 }]);
  assert.deepEqual(D.gastosPorCategoria(t, '2026-01', catDe, true), [{ categoria: D.CARTAO, total: 4000 }, { categoria: 'Mercado', total: 1000 }]);
});

test('saldoDiario: saldo real = saldo inicial + lançamentos do dia, com buraco onde falta extrato (fictício)', () => {
  const tx = (data, valor) => ({ id: data + valor, data, tipo: 'PIX ENVIADO', descricao: 'PIX', favorecido: 'X', doc: '1', valor });
  const L = D.saldoDiario([tx('2026-01-02', -500), tx('2026-01-03', 200), tx('2026-03-01', 100)], { '2026-01': { ini: 1000, fim: 700 }, '2026-03': { ini: 50, fim: 150 } });
  const v = (iso) => L.valores[D.indiceDia(L.t0, iso)];
  assert.equal(L.t0, '2025-12-31');
  assert.equal(v('2025-12-31'), 1000, 'saldo inicial');
  assert.equal(v('2026-01-01'), 1000, 'dia sem lançamento repete');
  assert.equal(v('2026-01-02'), 500);
  assert.equal(v('2026-01-03'), 700, 'bate com o saldo final do extrato');
  assert.equal(v('2026-02-10'), null, 'fevereiro sem extrato: buraco');
  assert.equal(v('2026-03-01'), 150);
  assert.equal(D.saldoDiario([], {}).t0, null);
});

test('saldosQueNaoFecham: avisa só quando o mês seguinte começa com outro saldo (fictício)', () => {
  assert.deepEqual(D.saldosQueNaoFecham({ '2026-01': { ini: 0, fim: 500 }, '2026-02': { ini: 500, fim: 900 } }), []);
  assert.deepEqual(D.saldosQueNaoFecham({ '2026-01': { ini: 0, fim: 500 }, '2026-02': { ini: 400, fim: 900 } }), [{ de: '2026-01', para: '2026-02', fim: 500, ini: 400 }]);
  assert.deepEqual(D.saldosQueNaoFecham({ '2026-01': { ini: 0, fim: 500 }, '2026-03': { ini: 1, fim: 2 } }), [], 'mês no meio sem extrato: não compara');
});
