// A unidade de persistência nunca é alterada. A embalagem é a unidade operacional.
export type Packaging = { unit: string; packageVolumeMl?: string | null; usageType?: string }
export const readDecimal = (value: string) => value.trim().replace(',', '.')
export const formatAmount = (value: number, digits = 3) => value.toLocaleString('pt-BR', { maximumFractionDigits: digits })
export const hasPackaging = (p: Packaging) => (p.usageType === undefined || p.usageType === 'INTERNAL') && ['L','ML'].includes(p.unit) && Number(p.packageVolumeMl) > 0
export const volumeMl = (quantity: string | number, unit: string) => Number(quantity) * (unit === 'L' ? 1000 : 1)
export const packageFactor = (p: Packaging) => Number(p.packageVolumeMl) / (p.unit === 'L' ? 1000 : 1)
export const packageLabel = (p: Packaging) => 'Emb. de ' + (Number(p.packageVolumeMl) >= 1000 ? formatAmount(Number(p.packageVolumeMl)/1000,6)+' L' : formatAmount(Number(p.packageVolumeMl))+' mL')
export function balanceLabel(quantity: string | number, p: Packaging) {
  if (!hasPackaging(p)) return formatAmount(Number(quantity))+' '+p.unit
  const total = Math.round(volumeMl(quantity,p.unit)*1000)/1000
  const v = Number(p.packageVolumeMl)
  if (total < 0) return formatAmount(total)+' mL'
  const whole = Math.floor((total+1e-8)/v)
  const rest = Math.max(0,Math.round((total-whole*v)*1000)/1000)
  return whole+' emb.'+(rest ? ' + '+formatAmount(rest)+' mL' : '')+' (equiv.)'
}
export function packageQuantityToStock(packages: string, remainingMl: string, p: Packaging): string | null {
  if (!hasPackaging(p) || !/^\d{1,11}$/.test(packages.trim()) || !/^\d{1,11}(\.\d{1,3})?$/.test(readDecimal(remainingMl||'0'))) return null
  const n=Number(packages), rest=Number(readDecimal(remainingMl||'0'))
  const ml=n*Number(p.packageVolumeMl)+rest
  const base=ml/(p.unit==='L'?1000:1)
  if (!Number.isFinite(base) || base>99999999999.999 || (p.unit==='L'&&Math.abs(ml-Math.round(ml))>1e-7)) return null
  // A distância até a unidade mínima do banco deve ser zero (salvo erro de ponto flutuante).
  return base.toFixed(3)
}
export function packageEquivalent(quantity: string | number, p: Packaging) {
  return hasPackaging(p) ? Number(quantity)/packageFactor(p) : Number(quantity)
}
export function packageCost(p: Packaging & { costPrice?: string }) {
  return (Number(p.costPrice??0)*(hasPackaging(p)?packageFactor(p):1)).toFixed(2)
}
