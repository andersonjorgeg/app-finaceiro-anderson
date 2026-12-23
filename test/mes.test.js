// Mês financeiro: começa no dia do salário e leva o nome do mês seguinte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExtrato } from '../src/parser.js';
import * as D from '../src/dash.js';
import { exportar, lerBackup } from '../src/backup.js';

const md = readFileSync(new URL('./fixtures/extrato-ficticio-2026-01-janeiro.md', import.meta.url), 'utf8');
const jan = parseExtrato(md).transacoes;
// "Fevereiro" fictício: mesmo extrato com as datas movidas (salário em 27/02).
const fev = parseExtrato(md.replace(/janeiro\/2026/g, 'fevereiro/2026').replace(/\b30\/01\b/g, '27/02').replace(/\b29\/01\b/g, '26/02').replace(/(\d\d)\/01\b/g, '$1/02')).transacoes;
const CFG = D.MES_PADRAO;
const tx = (data, extra = {}) => ({ id: data + JSON.stringify(extra), data, tipo: 'PIX ENVIADO', descricao: 'PIX ENVIADO', favorecido: 'X', doc: '-', valor: -100, ...extra });
const sal = (data, valor = 500000) => tx(data, { tipo: 'LIQUIDO DE VENCIMENTO', descricao: 'LIQUIDO DE VENCIMENTO', valor });

test('salário de 30/01 abre fevereiro; o resto de janeiro continua em janeiro', () => {
  const v = D.atribuirMes(jan, CFG);
  assert.equal(v.filter((t) => t.mes === '2026-01').length, 42);
  assert.equal(v.filter((t) => t.mes === '2026-02').length, 9);
  assert.ok(v.filter((t) => t.data === '2026-01-30').every((t) => t.mes === '2026-02'));
  assert.ok(v.filter((t) => t.data === '2026-01-29').every((t) => t.mes === '2026-01'));
});

test('nenhum valor se perde ou duplica ao trocar de mês', () => {
  const soma = (xs) => xs.reduce((a, t) => a + t.valor, 0);
  assert.equal(soma(D.atribuirMes(jan, CFG)), soma(jan));
  const v = D.atribuirMes([...jan, ...fev], CFG);
  assert.equal(D.listaMeses(v).reduce((a, m) => a + D.resumo(v, m).saldo, 0), soma([...jan, ...fev]));
});

test('o salário cai no mês novo e as entradas de janeiro são só os PIX recebidos', () => {
  const v = D.atribuirMes(jan, CFG);
  assert.equal(D.resumo(v, '2026-02').entradas, 320000);
  assert.equal(D.resumo(v, '2026-01').entradas, 14900 + 1400);
});

test('início: salário (1º líquido a partir do dia 25), dia de reserva e ajuste manual', () => {
  assert.deepEqual(D.inicioDoMes(jan, '2026-01', CFG), { data: '2026-01-30', origem: 'salario' });
  const semSalario = jan.filter((t) => t.tipo !== 'LIQUIDO DE VENCIMENTO');
  assert.deepEqual(D.inicioDoMes(semSalario, '2026-01', CFG), { data: '2026-01-30', origem: 'reserva' });
  assert.equal(D.inicioDoMes(semSalario, '2026-01', { ...CFG, reserva: 28 }).data, '2026-01-28');
  assert.equal(D.inicioDoMes([], '2026-02', CFG).data, '2026-02-28'); // fevereiro não tem dia 30
  assert.deepEqual(D.inicioDoMes(jan, '2026-01', { ...CFG, ajustes: { '2026-01': '2026-01-28' } }), { data: '2026-01-28', origem: 'ajuste' });
});

test('líquido antes do dia 25 (PL, férias, adiantamento) é ignorado; entre os do fim do mês vale o primeiro', () => {
  const xs = [sal('2026-01-10'), sal('2026-01-26'), sal('2026-01-30')];
  assert.equal(D.inicioDoMes(xs, '2026-01', CFG).data, '2026-01-26');
  assert.equal(D.inicioDoMes([sal('2026-01-10')], '2026-01', CFG).origem, 'reserva');
});

test('ajuste manual muda a atribuição das transações', () => {
  const v = D.atribuirMes(jan, { ...CFG, ajustes: { '2026-01': '2026-01-28' } });
  assert.ok(v.filter((t) => t.data === '2026-01-28').every((t) => t.mes === '2026-02'));
});

test('virada de ano: salário de 30/12 abre janeiro do ano seguinte', () => {
  const v = D.atribuirMes([tx('2026-12-29'), sal('2026-12-30'), tx('2026-12-31')], CFG);
  assert.deepEqual(v.map((t) => t.mes), ['2026-12', '2027-01', '2027-01']);
  assert.equal(D.proximoMes('2026-12'), '2027-01');
  assert.equal(D.mesAnterior('2027-01'), '2026-12');
});

test('desligado, volta ao mês do calendário', () => {
  assert.ok(D.atribuirMes(jan, { ...CFG, ativo: false }).every((t) => t.mes === t.data.slice(0, 7)));
  assert.equal(D.parciais(jan, { ...CFG, ativo: false }).size, 0);
});

test('mês parcial: falta o extrato do mês vizinho', () => {
  assert.deepEqual([...D.parciais(jan, CFG)].sort(), ['2026-01', '2026-02']);
  assert.deepEqual([...D.parciais([...jan, ...fev], CFG)].sort(), ['2026-01', '2026-03']); // fevereiro fecha completo
});

test('período mostrado: do salário até o dia antes do próximo', () => {
  assert.deepEqual(D.periodo([...jan, ...fev], CFG, '2026-02'), { de: '2026-01-30', ate: '2026-02-26' });
  assert.deepEqual(D.periodo(jan, CFG, '2026-02'), { de: '2026-01-30', ate: '2026-02-27' }); // sem fev: dia de reserva (28)
});

test('backup guarda e valida o início do mês', () => {
  const ok = lerBackup(exportar(jan, [], {}, { ativo: true, reserva: 29, ajustes: { '2026-01': '2026-01-28' } }));
  assert.equal(ok.inicio.reserva, 29);
  assert.equal(lerBackup(exportar(jan, [], {})).inicio, undefined); // backups antigos continuam valendo
  for (const ruim of [{ ativo: 1, reserva: 30, ajustes: {} }, { ativo: true, reserva: 10, ajustes: {} }, { ativo: true, reserva: 30, ajustes: { a: '<b>' } }]) {
    assert.throws(() => lerBackup(exportar(jan, [], {}, ruim)), /início de mês inválido/);
  }
});

test('fatura do cartão: até o dia de fechamento conta no mês, depois no mês seguinte (fictício)', () => {
  const f = (data) => ({ id: data, data, tipo: 'PAGAMENTO CARTAO CREDITO', descricao: 'PAGAMENTO CARTAO CREDITO', favorecido: '', doc: '1', valor: -1000 });
  const pix = { id: 'p', data: '2026-01-15', tipo: 'PIX ENVIADO', descricao: 'PIX ENVIADO', favorecido: 'X', doc: '2', valor: -500 };
  const txs = [f('2026-01-09'), f('2026-01-10'), f('2026-01-16'), f('2026-12-20'), pix];
  const mes = (cfg) => Object.fromEntries(D.atribuirMes(txs, cfg).map((t) => [t.id, t.mes]));
  const m = mes({ ativo: false, reserva: 30, faturaDia: 9, ajustes: {} });
  assert.equal(m['2026-01-09'], '2026-01');
  assert.equal(m['2026-01-10'], '2026-02', 'a partir do dia 10 vai para fevereiro');
  assert.equal(m['2026-01-16'], '2026-02');
  assert.equal(m['2026-12-20'], '2027-01', 'vira o ano');
  assert.equal(m.p, '2026-01', 'só a fatura muda; o resto segue a regra do mês');
  assert.equal(mes({ ativo: false, reserva: 30, faturaDia: 0, ajustes: {} })['2026-01-16'], '2026-01', 'faturaDia 0 desliga');
  assert.equal(mes({ ativo: true, reserva: 30, faturaDia: 9, ajustes: {} })['2026-01-16'], '2026-02', 'também com o mês financeiro ligado');
});

test('backup valida o dia de fechamento da fatura', () => {
  assert.equal(lerBackup(exportar(jan, [], {}, { ativo: true, reserva: 30, faturaDia: 9, ajustes: {} })).inicio.faturaDia, 9);
  assert.throws(() => lerBackup(exportar(jan, [], {}, { ativo: true, reserva: 30, faturaDia: 40, ajustes: {} })), /início de mês inválido/);
});

test('lançamento movido vai para o mês escolhido e guarda o mês de origem (fictício)', () => {
  const txs = [{ id: 'a', data: '2026-04-22', valor: -19078, tipo: 'X', descricao: 'LUZ', favorecido: 'LUZ' }];
  const [n] = D.atribuirMes(txs, { ...D.MES_PADRAO });
  assert.equal(n.mes, n.base);
  const [m] = D.atribuirMes(txs, { ...D.MES_PADRAO, movidos: { a: '2026-06' } });
  assert.equal(m.mes, '2026-06');
  assert.equal(m.base, n.base);
});
