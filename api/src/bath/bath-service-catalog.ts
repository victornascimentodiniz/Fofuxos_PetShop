// Os serviços clássicos preservam as chaves e os indicadores históricos.
export const standardBathServices = [
  { id: 'bath', name: 'Banho', hint: 'Banho simples por espécie e porte' },
  { id: 'grooming', name: 'Tosa', hint: 'Tosa completa ou higiênica' },
  { id: 'nails', name: 'Corte de unhas', hint: 'Adicional de manicure' },
  { id: 'perfume', name: 'Perfume', hint: 'Aplicação de perfume' },
  { id: 'ears', name: 'Limpeza de ouvidos', hint: 'Higienização dos ouvidos' },
  { id: 'hydration', name: 'Hidratação', hint: 'Tratamento hidratante' },
] as const;
export type StandardBathServiceKey = typeof standardBathServices[number]['id'];
export const standardBathServiceKeys = standardBathServices.map(service => service.id);
export type BathServiceDefinition = { id: string; name: string; hint: string; productId: string | null };
type CatalogProduct = { id: string; name: string; description: string | null; isService: boolean };
type CatalogRate = { productId: string; serviceKey: string };
type AvailableRate = {
  serviceKey: string; species: string; size: string; unitPrice: { toString(): string };
  product: { id: string; name: string; active: boolean; controlStock: boolean; unit: string; saleType: string; isService: boolean };
};
export type BathServiceOption = {
  id: string; name: string; prices: { species: string; size: string; unitPrice: string }[];
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const normalizeName = (name: string) => name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ');
const reservedNames = new Set([...standardBathServices.map(s => normalizeName(s.name)), 'limpar ouvidos']);

// UUID integral, codificado sem perdas em 22 caracteres. A chave total
// tem 29 caracteres e cabe nos VARCHAR(30) existentes de tarifas e linhas.
export function customBathServiceKey(productId: string): string {
  if (!uuid.test(productId)) throw new Error('Identificador de produto inválido.');
  return 'custom_' + Buffer.from(productId.replace(/-/g, ''), 'hex').toString('base64url');
}
export function isStandardBathServiceKey(key: unknown): key is StandardBathServiceKey {
  return typeof key === 'string' && standardBathServiceKeys.some(serviceKey => serviceKey === key);
}
export function isCustomBathServiceKey(key: unknown): key is string {
  return typeof key === 'string' && /^custom_[A-Za-z0-9_-]{22}$/.test(key);
}
export function isBathServiceBinding(key: unknown, productId: string): boolean {
  return isStandardBathServiceKey(key) || (isCustomBathServiceKey(key) && uuid.test(productId) && key === customBathServiceKey(productId));
}

export function resolveBathServiceSelection(data: { serviceKeys?: unknown } & Partial<Record<StandardBathServiceKey, unknown>>): string[] | null {
  if (data.serviceKeys !== undefined) {
    if (!Array.isArray(data.serviceKeys) || data.serviceKeys.length < 1 || data.serviceKeys.length > 50) return null;
    if (data.serviceKeys.some(key => !isStandardBathServiceKey(key) && !isCustomBathServiceKey(key))) return null;
    if (new Set(data.serviceKeys).size !== data.serviceKeys.length) return null;
    return [...data.serviceKeys] as string[];
  }
  const result = standardBathServiceKeys.filter(key => data[key] === true || (key === 'bath' && data[key] === undefined));
  return result.length ? result : null;
}

// Os produtos que já representam os seis serviços clássicos não aparecem
// novamente como personalizados. Todo novo produto do tipo Serviço fica
// disponível sem nova coluna, tabela, ou cadastro duplicado no banco.
export function buildBathServiceCatalog(products: readonly CatalogProduct[], rates: readonly CatalogRate[]): BathServiceDefinition[] {
  const standardProductIds = new Set(rates.filter(rate => isStandardBathServiceKey(rate.serviceKey)).map(rate => rate.productId));
  const customRateKeys = new Set(rates.filter(rate => isCustomBathServiceKey(rate.serviceKey)).map(rate => rate.serviceKey));
  const custom = products.filter(product => product.isService && !standardProductIds.has(product.id))
    .map(product => ({ product, id: customBathServiceKey(product.id) }))
    .filter(({ product, id }) => !reservedNames.has(normalizeName(product.name)) || customRateKeys.has(id))
    .map(({ product, id }) => ({
      id, name: product.name,
      hint: product.description?.trim() || 'Serviço personalizado',
      productId: product.id,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return [...standardBathServices.map(service => ({ ...service, productId: null })), ...custom];
}

// O PDV recebe somente tarifas válidas e ativas; a API valida tudo
// novamente ao abrir o atendimento e congela o preço em BathVisitLine.
export function buildBathServiceOptions(rates: readonly AvailableRate[]): BathServiceOption[] {
  const byKey = new Map<string, BathServiceOption>();
  for (const rate of rates) {
    const product = rate.product;
    if (!product.active || product.controlStock || product.unit !== 'UN' || product.saleType !== 'UNIT') continue;
    if (!isBathServiceBinding(rate.serviceKey, product.id)) continue;
    if (isCustomBathServiceKey(rate.serviceKey) && !product.isService) continue;
    if (!['DOG', 'CAT'].includes(rate.species) || !['SMALL', 'MEDIUM', 'LARGE', 'GIANT'].includes(rate.size)) continue;
    const option: BathServiceOption = byKey.get(rate.serviceKey) ?? {
      id: rate.serviceKey,
      name: standardBathServices.find(service => service.id === rate.serviceKey)?.name ?? product.name,
      prices: [],
    };
    option.prices.push({ species: rate.species, size: rate.size, unitPrice: rate.unitPrice.toString() });
    byKey.set(rate.serviceKey, option);
  }
  const standard = standardBathServiceKeys.flatMap(key => byKey.has(key) ? [byKey.get(key)!] : []);
  const custom = [...byKey.values()].filter(option => isCustomBathServiceKey(option.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  return [...standard, ...custom];
}
