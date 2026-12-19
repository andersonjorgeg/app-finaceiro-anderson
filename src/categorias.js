// Categorias: memória por favorecido (o que o usuário atribuiu) vence; depois palavras-chave (começo de palavra; até 4 letras, palavra inteira).
export const SEM = 'Sem categoria';
export const REGRAS_PADRAO = [
  ['IFOOD', 'Delivery'], ['SUPERMERCADO', 'Mercado'], ['ATACADO', 'Mercado'], ['HORTIFRUTI', 'Mercado'],
  ['DROGARIA', 'Farmácia'], ['FARMACIA', 'Farmácia'], ['NETFLIX', 'Assinaturas'], ['GLOBO', 'Assinaturas'],
  ['AGUA', 'Contas'], ['ESGOTO', 'Contas'], ['TELECOM', 'Contas'], ['MERCADO LIVRE', 'Compras online'], ['MERCADO', 'Mercado'], ['MERCEARIA', 'Mercado'], ['ACOUGUE', 'Mercado'], ['SACOLAO', 'Mercado'], ['EMPORIO', 'Mercado'], ['DROGA', 'Farmácia'],
  ['RESTAURANTE', 'Restaurantes'], ['LANCHONETE', 'Restaurantes'], ['PIZZARIA', 'Restaurantes'], ['PADARIA', 'Restaurantes'], ['POSTO', 'Combustível'], ['COMBUSTIVEL', 'Combustível'], ['LUZ', 'Contas'], ['RECARGA', 'Contas'], ['SAQUE', 'Saques'], ['DARF', 'Impostos'], ['JUROS', 'Juros e tarifas'], ['IOF', 'Juros e tarifas'],
];
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
// Texto comparável: sem acento, caixa alta, sem pontuação e com espaços únicos ("S/A" vira "S A").
const limpo = (s) => norm(s).replace(/[^A-Z0-9]+/g, ' ').trim();
const SUFIXOS = /\s(LTDA|EIRELI|EPP|MEI|S A)$/; // "SA" e "ME" sozinhos ficam: podem ser sobrenome (Sá)
// Nome do favorecido normalizado para agrupar variantes: sem acento/pontuação e sem sufixo de empresa (LTDA, S/A…).
export function normNome(s) {
  let n = limpo(s || '');
  for (let ant = ''; ant !== n;) { ant = n; n = n.replace(SUFIXOS, ''); }
  return n || limpo(s || '');
}
export const chaveFav = (t) => normNome(t.favorecido || t.descricao || '');
// Memorizados salvos com a regra antiga de nome passam pela regra nova (agrupa variantes).
export const renormalizarMemo = (memo) => Object.fromEntries(Object.entries(memo).map(([k, v]) => [normNome(k), v]));
// Regras novas do padrão entram sem apagar o que a pessoa mudou: só as que ela ainda não viu.
export function mesclarPadrao(regras, vistos) {
  const tem = new Set([...regras.map((r) => limpo(r[0])), ...vistos]);
  const novas = REGRAS_PADRAO.filter(([kw]) => !tem.has(limpo(kw)));
  return { regras: [...regras, ...novas.map((r) => [...r])], vistos: REGRAS_PADRAO.map((r) => limpo(r[0])) };
}

// catTx: categoria escolhida para um lançamento só (por id). Vale mais que tudo.
export function criarCategorizador(regras = REGRAS_PADRAO, memo = {}, catTx = {}) {
  const res = regras
    .filter(([kw]) => limpo(kw).length > 1) // 1 letra só casaria quase tudo
    .map(([kw, cat]) => [new RegExp(`\\b${limpo(kw)}${limpo(kw).length <= 4 ? '\\b' : ''}`), cat]); // até 4 letras: palavra inteira (LUZ não pega Luzia)
  return (t) => {
    if (t.id && catTx[t.id]) return catTx[t.id];
    const k = chaveFav(t);
    if (k && memo[k]) return memo[k];
    const texto = limpo(`${t.favorecido} ${t.descricao}`);
    return res.find(([re]) => re.test(texto))?.[1] ?? SEM;
  };
}
