import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExtrato, mesclar } from '../src/parser.js';

const texto = readFileSync(new URL('./fixtures/extrato-ficticio-2026-01-janeiro.md', import.meta.url), 'utf8');
const r = parseExtrato(texto);
const achar = (f) => r.transacoes.filter(f);

test('mês, saldos e conferência fecham sem avisos', () => {
  assert.equal(r.mes, '2026-01');
  assert.equal(r.saldoInicial, -120000);
  assert.equal(r.saldoFinal, -72215);
  assert.equal(r.transacoes.reduce((a, t) => a + t.valor, r.saldoInicial), r.saldoFinal);
  assert.deepEqual(r.avisos, []);
  assert.equal(r.transacoes.length, 51);
});

test('ignora resumo, saldos por período, poupança e cabeçalhos repetidos', () => {
  assert.ok(!r.transacoes.some((t) => /SALDO (EM|ANTERIOR|ATUAL)|Provis|Limite Contr|POUPAN/i.test(t.descricao + t.favorecido)));
});

test('data herdada, inclusive após quebra de página', () => {
  assert.equal(achar((t) => t.favorecido === 'ESCOLA EXEMPLO LTDA')[0].data, '2026-01-07');
  assert.equal(achar((t) => t.favorecido === 'Paulo Roberto Nunes')[0].data, '2026-01-12');
  assert.equal(achar((t) => t.data === "2026-01-30").length, 9);
});

test('débito é negativo, crédito positivo, milhar e vírgula', () => {
  assert.equal(achar((t) => t.tipo === 'LIQUIDO DE VENCIMENTO')[0].valor, 320000);
  assert.equal(achar((t) => t.tipo === 'PIX RECEBIDO').map((t) => t.valor).join(), '14900,1400');
  assert.equal(achar((t) => t.favorecido === 'COMERCIO DE CEREAIS EXEMPLO')[0].valor, -21433);
});

test('favorecido na mesma linha do tipo ou na linha seguinte', () => {
  assert.equal(achar((t) => t.tipo === 'PIX RECEBIDO')[0].favorecido, 'JOANA PEREIRA LIMA');
  assert.equal(achar((t) => t.valor === -1725)[0].favorecido, 'CASA DE MASSAS EXEMPLO');
  assert.equal(achar((t) => t.valor === -2790)[0].favorecido, 'PRODUTOS GLOBO');
});

test('débito Visa traz a data real da compra e o estabelecimento', () => {
  const t = achar((x) => x.doc === '333669')[0];
  assert.equal(t.data, '2026-01-05');
  assert.equal(t.dataCompra, '2026-01-03');
  assert.equal(t.favorecido, 'PADARIA EXEMPLO 10');
});

test('tipos de juros, IOF e fatura', () => {
  assert.equal(achar((t) => t.tipo === 'JUROS SALDO UTILIZ').length, 1);
  assert.equal(achar((t) => t.tipo === 'IOF').reduce((a, t) => a + t.valor, 0), -1300);
  assert.equal(achar((t) => t.tipo === 'PAGAMENTO CARTAO CREDITO')[0].valor, -18000);
});

test('saldo que não bate gera aviso', () => {
  const ruim = texto.replace('SALDO EM 31/01                                                                     722,15-',
    'SALDO EM 31/01                                                                     700,00-');
  assert.ok(parseExtrato(ruim).avisos.some((a) => a.includes('Saldo não confere')));
});

test('saldo do dia que diverge gera aviso', () => {
  const ruim = texto.replace('1.837,80-', '1.800,00-');
  assert.ok(parseExtrato(ruim).avisos.some((a) => a.includes('diverge')));
});

test('ids únicos e reimportação não duplica', () => {
  assert.equal(new Set(r.transacoes.map((t) => t.id)).size, r.transacoes.length);
  const once = mesclar([], r.transacoes);
  assert.equal(mesclar(once, parseExtrato(texto).transacoes).length, 51);
});

test('compra de dezembro em extrato de janeiro cai no ano anterior', () => {
  const x = texto.replace('03/01 PADARIA EXEMPLO 10', '28/12 PADARIA EXEMPLO 10');
  assert.equal(parseExtrato(x).transacoes.find((t) => t.doc === '333669').dataCompra, '2025-12-28');
});

test('texto sem extrato retorna avisos, sem quebrar', () => {
  assert.ok(parseExtrato('lixo').avisos.length > 0);
});

test('fatura, juros, IOF e salário não têm favorecido (linha 2 é só detalhe)', () => {
  for (const tp of ['PAGAMENTO CARTAO CREDITO', 'JUROS SALDO UTILIZ', 'IOF', 'LIQUIDO DE VENCIMENTO']) {
    assert.ok(achar((t) => t.tipo === tp).every((t) => t.favorecido === ''));
  }
});

test('sem mês/ano no título, nada é importado (evita datas lixo)', () => {
  const x = parseExtrato(texto.replace(/janeiro\/2026/g, ''));
  assert.equal(x.transacoes.length, 0);
  assert.ok(x.avisos.some((a) => a.includes('Mês/ano')));
});

test('espaços diferentes (PDF x .md) geram exatamente os mesmos ids', () => {
  const comoPdf = texto.replace(/(?<=\S) (?=\S)/g, '  ').replace(/^ +/gm, '');
  assert.deepEqual(parseExtrato(comoPdf).transacoes.map((t) => t.id), r.transacoes.map((t) => t.id));
  assert.deepEqual(parseExtrato(comoPdf).avisos, []);
});

test('saque: linha 2 só com data/hora não vira favorecido (dados fictícios)', () => {
  const r = parseExtrato(`EXTRATO CONSOLIDADO
janeiro/2026
SALDO EM 31/12 100,00
02/01 SAQUE DINHEIRO BANCO 24H 000001 50,00-
02/01 10:30
SALDO EM 02/01 50,00
Saldos por Período`);
  assert.equal(r.transacoes.length, 1);
  assert.equal(r.transacoes[0].favorecido, '');
});
