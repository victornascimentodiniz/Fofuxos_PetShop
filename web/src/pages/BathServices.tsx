import '../styles/bath-services-dark.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Droplets, RefreshCw, Save, Scissors, PawPrint } from 'lucide-react'
import api from '../services/api'
import { getApiError } from '../services/management.service'
import { usePermissions } from '../hooks/usePermissions'

type ServiceKey = 'bath' | 'grooming' | 'nails' | 'perfume' | 'ears' | 'hydration'
type Species = 'DOG' | 'CAT'
type Size = 'SMALL' | 'MEDIUM' | 'LARGE' | 'GIANT'
type Product = { id: string; name: string; salePrice: string }
type Rate = { id: string; serviceKey: ServiceKey; species: Species; size: Size; productId: string; unitPrice: string; active: boolean; product: Product }
type Data = { rates: Rate[]; products: Product[] }
type Form = { productId: string; prices: Record<Size, string> }
const services: { id: ServiceKey; name: string; hint: string }[] = [
  { id: 'bath', name: 'Banho', hint: 'Banho simples por espécie e porte' },
  { id: 'grooming', name: 'Tosa', hint: 'Tosa completa ou higiênica' },
  { id: 'nails', name: 'Corte de unhas', hint: 'Adicional de manicure' },
  { id: 'perfume', name: 'Perfume', hint: 'Aplicação de perfume' },
  { id: 'ears', name: 'Limpeza de ouvidos', hint: 'Higienização dos ouvidos' },
  { id: 'hydration', name: 'Hidratação', hint: 'Tratamento hidratante' },
]
const sizes: { id: Size; name: string }[] = [
  { id: 'SMALL', name: 'Pequeno' }, { id: 'MEDIUM', name: 'Médio' },
  { id: 'LARGE', name: 'Grande' }, { id: 'GIANT', name: 'Gigante' },
]
const blank = (): Form => ({ productId: '', prices: { SMALL: '', MEDIUM: '', LARGE: '', GIANT: '' } })
const money = (value: string | number) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const keyOf = (service: ServiceKey, species: Species) => `${service}:${species}`
const card: React.CSSProperties = { border: '1px solid var(--border-color,#e5dce9)', background: 'var(--surface,#fff)', borderRadius: 24, padding: 22, boxShadow: '0 10px 28px #351a390a' }
const field: React.CSSProperties = { border: '1px solid var(--border-color,#d6cedd)', background: 'var(--surface,#fff)', color: 'inherit', borderRadius: 14, padding: '12px 14px', width: '100%', minWidth: 0 }
const button: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 14, padding: '11px 16px', cursor: 'pointer', border: '1px solid #ddd0e4', fontWeight: 750 }

export default function BathServices() {
  const { hasPermission } = usePermissions()
  const canEdit = hasPermission('products.update') && hasPermission('products.price')
  const [data, setData] = useState<Data>({ rates: [], products: [] })
  const [species, setSpecies] = useState<Species>('DOG')
  const [service, setService] = useState<ServiceKey>('bath')
  const [forms, setForms] = useState<Record<string, Form>>({})
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const selected = forms[keyOf(service, species)] ?? blank()
  const preview = useMemo(() => sizes.reduce((n, s) => n + (Number(selected.prices[s.id]) || 0), 0), [selected])

  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const { data: result } = await api.get<Data>('/bath/rates')
      setData(result)
      const next: Record<string, Form> = {}
      for (const item of result.rates) {
        const k = keyOf(item.serviceKey, item.species ?? 'DOG')
        if (!next[k]) next[k] = blank()
        next[k].productId = item.productId
        next[k].prices[item.size] = String(item.unitPrice ?? item.product.salePrice)
      }
      setForms(next)
    } catch (err) { setError(getApiError(err)) }
    finally { setBusy(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  function updateForm(change: (form: Form) => Form) {
    const k = keyOf(service, species)
    setForms(previous => ({ ...previous, [k]: change(previous[k] ?? blank()) }))
    setOk('')
  }
  async function save() {
    if (!canEdit || saving) return
    if (!selected.productId) { setError('Selecione o produto base para este serviço.'); return }
    for (const s of sizes) {
      const value = selected.prices[s.id].trim().replace(',', '.')
      const n = Number(value)
      if (!value || !Number.isFinite(n) || n <= 0 || n > 999999 || Math.round(n * 100) / 100 !== n) {
        setError(`Informe um preço válido para o porte ${s.name} (até duas casas decimais).`)
        return
      }
    }
    setSaving(true); setError(''); setOk('')
    try {
      await api.post('/bath/rates/table', { serviceKey: service, species, productId: selected.productId,
        prices: Object.fromEntries(sizes.map(s => [s.id, selected.prices[s.id].trim().replace(',', '.')])) })
      await load()
      setOk(`Tabela de ${services.find(s => s.id === service)?.name} para ${species === 'DOG' ? 'cães' : 'gatos'} salva com os quatro portes.`)
    } catch (err) { setError(getApiError(err)) }
    finally { setSaving(false) }
  }
  return <div className="bath-services-page" style={{ padding: '28px clamp(16px,3vw,40px)', maxWidth: 1360, margin: 'auto', color: 'inherit' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 18, marginBottom: 24 }}>
      <div><div style={{ fontWeight: 800, letterSpacing: 2, fontSize: 11, color: '#AD4679' }}>FOFUXOS · ATENDIMENTOS</div>
        <h1 style={{ fontSize: 30, fontWeight: 850, margin: '6px 0' }}>Montagem de serviços</h1>
        <p style={{ opacity: .72, margin: 0 }}>Um cadastro por serviço. Preços diferentes para cães, gatos e cada porte.</p>
      </div>
      <button type="button" style={button} disabled={busy || saving} onClick={() => void load()}><RefreshCw size={17}/> Atualizar</button>
    </header>
    <div style={{ ...card, marginBottom: 22, background: 'var(--surface-secondary,#fbf6fa)' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}><PawPrint color="#AD4679"/><strong>Como cadastrar sem repetir produtos</strong></div>
      <p style={{ margin: 0, lineHeight: 1.6, fontSize: 14 }}>Em <Link to="/produtos" style={{ color: '#AD4679', fontWeight: 800 }}>Cadastros → Produtos</Link> crie somente <strong>Banho</strong>, <strong>Tosa</strong>, <strong>Corte de unhas</strong> e os demais serviços que oferecer. Selecione <strong>Serviço</strong> (o formulário ocultará estoque, prateleira e preço fixo). Depois escolha o item aqui e configure todos os valores por espécie e porte, em uma única tela.</p>
    </div>
    {error && <div role="alert" style={{ padding: 14, borderRadius: 14, background: '#fff0f1', color: '#922d45', marginBottom: 16 }}><AlertCircle size={16} style={{ display: 'inline' }}/> {error}</div>}
    {ok && <div role="status" style={{ padding: 14, borderRadius: 14, background: '#e8f8f0', color: '#176c4d', marginBottom: 16 }}><CheckCircle2 size={16} style={{ display: 'inline' }}/> {ok}</div>}
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 265px) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      <nav aria-label="Tipos de serviço" style={{ ...card, padding: 12, display: 'grid', gap: 6 }}>
        {services.map(s => <button type="button" key={s.id} onClick={() => { setService(s.id); setError(''); setOk('') }}
          style={{ border: 'none', textAlign: 'left', padding: 14, borderRadius: 14, cursor: 'pointer', background: service === s.id ? '#AD4679' : 'transparent', color: service === s.id ? 'white' : 'inherit' }}>
          <strong style={{ display: 'block' }}>{s.name}</strong><small style={{ opacity: .78 }}>{s.hint}</small>
        </button>)}
      </nav>
      <section style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}><Scissors size={21} color="#AD4679"/><h2 style={{ fontSize: 22, margin: 0 }}>{services.find(s => s.id === service)?.name}</h2></div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 22 }}>
          {(['DOG','CAT'] as const).map(s => <button key={s} type="button" onClick={() => { setSpecies(s); setError(''); setOk('') }}
            style={{ ...button, background: species === s ? '#AD4679' : 'var(--surface-secondary,#f5f2f6)', color: species === s ? '#fff' : 'inherit', borderColor: species === s ? '#AD4679' : 'var(--border-color,#ddd)' }}>{s === 'DOG' ? '🐶 Cães' : '🐱 Gatos'}</button>)}
        </div>
        <label htmlFor="base-service" style={{ display: 'block', fontWeight: 750, marginBottom: 8 }}>Item base do catálogo</label>
        <select id="base-service" value={selected.productId} disabled={!canEdit || busy || saving} style={{ ...field, marginBottom: 20 }}
          onChange={e => updateForm(f => ({ ...f, productId: e.target.value, prices: sizes.every(s => !f.prices[s.id]) ? Object.fromEntries(sizes.map(s => [s.id, data.products.find(p => p.id === e.target.value)?.salePrice ?? ''])) as Record<Size,string> : f.prices }))}>
          <option value="">Selecione o produto/serviço base</option>{data.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <h3 style={{ fontSize: 16, margin: '0 0 12px' }}>Preços por porte</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 22 }}>
          {sizes.map((s, i) => <label key={s.id} style={{ borderRadius: 18, padding: 15, border: '1px solid var(--border-color,#e3d9e8)', background: 'var(--surface-secondary,#f9f6fa)' }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 800, marginBottom: 8 }}>{s.name}</span>
            <span style={{ display: 'block', fontSize: 11, opacity: .7, marginBottom: 8 }}>{['Até 10 kg','Até 25 kg','Até 40 kg','Acima de 40 kg'][i]}</span>
            <span style={{ display: 'block', fontSize: 12, marginBottom: 5 }}>Valor em R$</span>
            <input type="text" inputMode="decimal" disabled={!canEdit || saving} value={selected.prices[s.id]} placeholder="0,00" style={field}
              onChange={e => updateForm(f => ({ ...f, prices: { ...f.prices, [s.id]: e.target.value } }))}/>
          </label>)}
        </div>
        <div style={{ padding: 16, background: 'var(--surface-secondary,#f6f2f8)', borderRadius: 16, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div><strong>4 preços para {species === 'DOG' ? 'cães' : 'gatos'}</strong><div style={{ fontSize: 12, opacity: .72 }}>Cada atendimento recebe o preço do porte correspondente. Soma de referência: {money(preview)}.</div></div>
          <button type="button" disabled={!canEdit || busy || saving} onClick={() => void save()} style={{ ...button, border: 'none', background: '#168a5d', color: '#fff', opacity: !canEdit || busy || saving ? .6 : 1 }}><Save size={17}/> {saving ? 'Salvando...' : 'Salvar tabela'}</button>
        </div>
        <p style={{ fontSize: 12, opacity: .72, lineHeight: 1.6, marginBottom: 0 }}><Droplets size={14} style={{ display: 'inline', marginRight: 5 }}/>Shampoo e condicionador são consumos internos separados, com baixa no estoque. O preço do serviço é congelado quando o atendimento é aberto. Não é necessário criar quatro produtos para cada porte.</p>
      </section>
    </div>
  </div>
}
