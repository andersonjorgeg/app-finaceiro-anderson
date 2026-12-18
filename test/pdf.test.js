import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparLinhas } from '../src/pdf.js';

const it = (str, x, y, w = str.length * 4) => ({ str, x, y, w });

test('junta pedaços na mesma altura, da esquerda para a direita, com separação por colunas', () => {
  const l = agruparLinhas([it('17,00-', 400, 700.4), it('PIX ENVIADO', 85, 700), it('-', 330, 700), it('02/01', 30, 700.9)]);
  assert.deepEqual(l, ['02/01  PIX ENVIADO  -  17,00-']);
});

test('linhas saem de cima para baixo e itens vazios são ignorados', () => {
  const l = agruparLinhas([it('segunda', 30, 600), it('  ', 50, 650), it('primeira', 30, 700)]);
  assert.deepEqual(l, ['primeira', 'segunda']);
});

test('pedaços colados não ganham espaço extra no meio da palavra', () => {
  assert.deepEqual(agruparLinhas([it('SUPER', 30, 500, 20), it('MERCADO', 50, 500, 28)]), ['SUPERMERCADO']);
});
