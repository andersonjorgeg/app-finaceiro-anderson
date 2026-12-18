// Categorias por palavra-chave (começo de palavra). Edição pelo usuário: etapa 3.
export const SEM = 'Sem categoria';
export const REGRAS_PADRAO = [
  ['IFOOD', 'Delivery'], ['SUPERMERCADO', 'Mercado'], ['ATACADO', 'Mercado'], ['HORTIFRUTI', 'Mercado'],
  ['DROGARIA', 'Farmácia'], ['FARMACIA', 'Farmácia'], ['NETFLIX', 'Assinaturas'], ['GLOBO', 'Assinaturas'],
  ['AGUA', 'Contas'], ['ESGOTO', 'Contas'], ['TELECOM', 'Contas'], ['JUROS', 'Juros e tarifas'], ['IOF', 'Juros e tarifas'],
];
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

export function categoria(t, regras = REGRAS_PADRAO) {
  const texto = norm(`${t.favorecido} ${t.descricao}`);
  for (const [kw, cat] of regras) {
    if (new RegExp(`\\b${norm(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(texto)) return cat;
  }
  return SEM;
}
