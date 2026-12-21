import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExtrato, mesclar } from '../src/parser.js';
import { criarCategorizador, chaveFav, REGRAS_PADRAO, SEM } from '../src/categorias.js';
import { semCategoria, gastosPorCategoria, resumo } from '../src/dash.js';
import { exportar, lerBackup } from '../src/backup.js';

const txs = parseExtrato(readFileSync(new URL('./fixtures/extrato-ficticio-2026-01-janeiro.md', import.meta.url), 'utf8')).transacoes;
const ana = { favorecido: 'Ana Paula Lima Souza', descricao: 'PIX ENVIADO' };

test('PIX para pessoa não tem categoria automática', () => {
  assert.equal(criarCategorizador()(ana), SEM);
});

test('memória por favorecido vence as regras e ignora acento/caixa/espaços', () => {
  const c = criarCategorizador(REGRAS_PADRAO, { 'ANA PAULA LIMA SOUZA': 'Família' });
  assert.equal(c({ ...ana, favorecido: 'ana  paula lima souza' }), 'Família');
  const c2 = criarCategorizador(REGRAS_PADRAO, { 'DROGARIA EXEMPLO': 'Saúde' });
  assert.equal(c2({ favorecido: 'Drogaria Exemplo', descricao: 'DEBITO VISA' }), 'Saúde');
});

test('regras editáveis: nova regra, palavra vazia é ignorada, caracteres especiais não quebram', () => {
  const c = criarCategorizador([['PADARIA', 'Padaria'], ['  ', 'Lixo'], ['C++(', 'X']]);
  assert.equal(c({ favorecido: 'PADARIA EXEMPLO 10', descricao: 'DEBITO VISA' }), 'Padaria');
  assert.equal(c({ favorecido: 'QUALQUER COISA', descricao: 'PIX' }), SEM);
});

test('semCategoria agrupa por favorecido e some ao memorizar', () => {
  const antes = semCategoria(txs, criarCategorizador());
  const a = antes.find((x) => x.chave === 'ANA PAULA LIMA SOUZA');
  assert.deepEqual([a.qtd, a.total], [5, 7800]);
  assert.ok(!antes.some((x) => /FATURA|CARTAO|JUROS|^$/.test(x.chave)));
  const c = criarCategorizador(REGRAS_PADRAO, { [a.chave]: 'Família' });
  assert.ok(!semCategoria(txs, c).some((x) => x.chave === a.chave));
  assert.equal(gastosPorCategoria(txs, '2026-01', c).find((x) => x.categoria === 'Família').total, 7800);
});

test('categorizar não muda o total de gastos', () => {
  const c = criarCategorizador(REGRAS_PADRAO, { 'ANA PAULA LIMA SOUZA': 'Família' });
  const soma = (cat) => gastosPorCategoria(txs, '2026-01', cat).reduce((s, x) => s + x.total, 0);
  assert.equal(soma(c), soma(criarCategorizador()));
  assert.equal(soma(c), resumo(txs, '2026-01').gastos);
});

test('backup: ida e volta preserva tudo e restaurar não duplica', () => {
  const d = lerBackup(exportar(txs, REGRAS_PADRAO, { X: 'Y' }));
  assert.equal(d.transacoes.length, txs.length);
  assert.deepEqual(d.memo, { X: 'Y' });
  assert.equal(mesclar(txs, d.transacoes).length, txs.length);
});

test('backup inválido é recusado com mensagem', () => {
  assert.throws(() => lerBackup('não é json'), /JSON/);
  assert.throws(() => lerBackup('{"versao":2}'), /backup deste app/);
  const ruim = JSON.parse(exportar(txs, [], {}));
  ruim.transacoes[0].valor = 1.5;
  assert.throws(() => lerBackup(JSON.stringify(ruim)), /transações inválidas/);
  ruim.transacoes[0].valor = 1; ruim.regras = [['a']];
  assert.throws(() => lerBackup(JSON.stringify(ruim)), /regras inválidas/);
  assert.throws(() => lerBackup(JSON.stringify({ versao: 1, transacoes: [], regras: [], memo: { a: 1 } })), /memorizadas/);
});

test('backup com dataCompra malformada é recusado (evita HTML injetado)', () => {
  const ruim = JSON.parse(exportar(txs, [], {}));
  ruim.transacoes[0].dataCompra = '<b>x</b>';
  assert.throws(() => lerBackup(JSON.stringify(ruim)), /transações inválidas/);
  ruim.transacoes[0].dataCompra = '2026-01-03';
  assert.doesNotThrow(() => lerBackup(JSON.stringify(ruim)));
});

test('contas de luz, recarga, saque e DARF ganham categoria padrão (dados fictícios)', () => {
  const cat = criarCategorizador();
  const t = (descricao) => ({ descricao, favorecido: '' });
  assert.equal(cat(t('PAGAMENTO CONTA LUZ EM CANAIS')), 'Contas');
  assert.equal(cat(t('RECARGA TELEFONE CELULAR')), 'Contas');
  assert.equal(cat(t('SAQUE DINHEIRO BANCO 24H')), 'Saques');
  assert.equal(cat(t('PAGAMENTO DARF EM CANAIS')), 'Impostos');
});

test('lançamento sem favorecido usa a descrição como chave e pode ser reclassificado (fictício)', () => {
  const t = { descricao: 'PAGAMENTO CONTA LUZ EM CANAIS', favorecido: '' };
  const cat = criarCategorizador([], { [chaveFav(t)]: 'Casa' });
  assert.equal(cat(t), 'Casa');
});

import { normNome, renormalizarMemo, mesclarPadrao } from '../src/categorias.js';
test('normNome agrupa variantes: acento, pontuação, caixa e sufixo de empresa (fictício)', () => {
  const v = ['Mercado São José Ltda.', 'MERCADO SAO JOSE LTDA', 'mercado sao jose  S/A', 'Mercado Sao Jose'];
  assert.equal(new Set(v.map(normNome)).size, 1);
  assert.equal(normNome('Mercado São José Ltda.'), 'MERCADO SAO JOSE');
  assert.equal(normNome('LTDA'), 'LTDA', 'só o sufixo: mantém o nome');
  assert.notEqual(normNome('Ana Paula Sá'), normNome('Ana Paula'), 'Sá é sobrenome, não sufixo');
});

test('MERCADO cai em Mercado, mas MERCADO LIVRE não (fictício)', () => {
  const c = criarCategorizador();
  assert.equal(c({ favorecido: 'MERCADO SAO JOSE LTDA', descricao: 'DEBITO VISA' }), 'Mercado');
  assert.equal(c({ favorecido: 'MERCADO LIVRE', descricao: 'DEBITO VISA' }), 'Compras online');
  assert.equal(c({ favorecido: 'Sacolão da Ana ME', descricao: 'PIX' }), 'Mercado');
});

test('memorizados antigos passam pela regra nova e regras padrão novas entram sem apagar as da pessoa', () => {
  assert.deepEqual(renormalizarMemo({ 'ANA SOUZA LTDA': 'X' }), { 'ANA SOUZA': 'X' });
  const r = mesclarPadrao([['IFOOD', 'Delivery'], ['MEU', 'Meu']], []);
  assert.ok(r.regras.some(([k]) => k === 'MERCADO') && r.regras.some(([k]) => k === 'MEU'));
  assert.equal(mesclarPadrao(r.regras, r.vistos).regras.length, r.regras.length, 'segunda vez não duplica');
  const apagou = mesclarPadrao([['MEU', 'Meu']], REGRAS_PADRAO.map(([k]) => k));
  assert.ok(!apagou.regras.some(([k]) => k === 'MERCADO'), 'regra padrão já vista e apagada não volta');
});

test('backup guarda e valida os saldos dos extratos (fictício)', () => {
  const ok = JSON.parse(exportar([], [], {}, undefined, { '2026-01': { ini: 100, fim: 200 } }));
  assert.deepEqual(ok.saldos, { '2026-01': { ini: 100, fim: 200 } });
  assert.deepEqual(lerBackup(exportar([], [], {}, undefined, { '2026-01': { ini: 100, fim: 200 } })).saldos, { '2026-01': { ini: 100, fim: 200 } });
  assert.throws(() => lerBackup(exportar([], [], {}, undefined, { janeiro: { ini: 1, fim: 2 } })), /saldos inválidos/);
});

test('palavra curta casa só como palavra inteira; backup antigo é convertido (fictício)', () => {
  const c = criarCategorizador();
  const t = (favorecido, descricao = 'PIX ENVIADO') => ({ favorecido, descricao });
  assert.equal(c(t('Luzia Souza Lima')), SEM);
  assert.equal(c(t('Luzimar Alves')), SEM);
  assert.equal(c(t('', 'PAGAMENTO CONTA LUZ EM CANAIS')), 'Contas');
  assert.equal(c(t('', 'PAGAMENTO DARF EM CANAIS')), 'Impostos');
  assert.equal(c(t('Darfino Silva')), SEM);
  assert.equal(c(t('SUPERMERCADO EXEMPLO')), 'Mercado', 'palavra longa continua casando no começo');
});

test('categoria de um lançamento só vale mais que memorizado e regras (fictício)', () => {
  const a = { id: 'a', favorecido: 'Monique Duarte', descricao: 'PIX ENVIADO' };
  const b = { id: 'b', favorecido: 'Monique Duarte', descricao: 'PIX ENVIADO' };
  const c = criarCategorizador([], { [chaveFav(a)]: 'Uber' }, { b: 'Família' });
  assert.equal(c(a), 'Uber');
  assert.equal(c(b), 'Família', 'só o lançamento b mudou');
});

test('backup guarda e valida categorias por lançamento (fictício)', () => {
  const t = exportar([], [], {}, undefined, undefined, { x: 'Família' });
  assert.deepEqual(lerBackup(t).catTx, { x: 'Família' });
  assert.throws(() => lerBackup(exportar([], [], {}, undefined, undefined, { x: 3 })), /por lançamento inválidas/);
});

test('backup guarda e valida categorias criadas à mão (fictício)', () => {
  const t = exportar([], [], {}, undefined, undefined, undefined, ['Pet']);
  assert.deepEqual(lerBackup(t).extras, ['Pet']);
  assert.throws(() => lerBackup(exportar([], [], {}, undefined, undefined, undefined, [3])), /criadas inválidas/);
});
