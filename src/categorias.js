// Categorias: memória por favorecido (o que o usuário atribuiu) vence; depois palavras-chave (começo de palavra).
export const SEM = 'Sem categoria';
export const REGRAS_PADRAO = [
  ['IFOOD', 'Delivery'], ['SUPERMERCADO', 'Mercado'], ['ATACADO', 'Mercado'], ['HORTIFRUTI', 'Mercado'],
  ['DROGARIA', 'Farmácia'], ['FARMACIA', 'Farmácia'], ['NETFLIX', 'Assinaturas'], ['GLOBO', 'Assinaturas'],
  ['AGUA', 'Contas'], ['ESGOTO', 'Contas'], ['TELECOM', 'Contas'], ['LUZ', 'Contas'], ['RECARGA', 'Contas'], ['SAQUE', 'Saques'], ['DARF', 'Impostos'], ['JUROS', 'Juros e tarifas'], ['IOF', 'Juros e tarifas'],
];
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
export const chaveFav = (t) => norm(t.favorecido || t.descricao || '').replace(/\s+/g, ' ').trim();

export function criarCategorizador(regras = REGRAS_PADRAO, memo = {}) {
  const res = regras
    .filter(([kw]) => norm(kw).trim())
    .map(([kw, cat]) => [new RegExp(`\\b${norm(kw).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), cat]);
  return (t) => {
    const k = chaveFav(t);
    if (k && memo[k]) return memo[k];
    const texto = norm(`${t.favorecido} ${t.descricao}`);
    return res.find(([re]) => re.test(texto))?.[1] ?? SEM;
  };
}
