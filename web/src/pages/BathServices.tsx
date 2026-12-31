import '../styles/bath-services-dark.css'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Droplets, RefreshCw, Save, Scissors, PawPrint, Plus, Search } from 'lucide-react'
import api from '../services/api'
import { getApiError } from '../services/management.service'
import { usePermissions } from '../hooks/usePermissions'

type ServiceKey = string
type Species = 'DOG' | 'CAT'
type Size = 'SMALL' | 'MEDIUM' | 'LARGE' | 'GIANT'
type Product = { id: string; name: string; salePrice: string }
type Rate = { id: string; serviceKey: ServiceKey; species: Species; size: Size; productId: string; unitPrice: string; active: boolean; product: Product }
type BathServiceItem = { id: ServiceKey; name: string; hint: string; productId: string | null }
type Category = { id: string; name: string }
type Data = { rates: Rate[]; products: Product[]; services: BathServiceItem[] }
type NewServiceForm = { name: string; categoryId: string; description: string }
type Form = { productId: string; prices: Record<Size, string> }
const sizes: { id: Size; name: string }[] = [
  { id: 'SMALL', name: 'Pequeno' }, { id: 'MEDIUM', name: 'Médio' },
  { id: 'LARGE', name: 'Grande' }, { id: 'GIANT', name: 'Gigante' },
]
const blank = (): Form => ({ productId: '', prices: { SMALL: '', MEDIUM: '', LARGE: '', GIANT: '' } })
const money = (value: string | number) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const keyOf = (service: ServiceKey, species: Species) => `${service}:${species}`
const normalizeName = (value: string) => value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ')
const newServiceBlank = (): NewServiceForm => ({ name: '', categoryId: '', description: '' })
const card: React.CSSProperties = { border: '1px solid var(--border-color,#e5dce9)', background: 'var(--surface,#fff)', borderRadius: 24, padding: 22, boxShadow: '0 10px 28px #351a390a' }
const field: React.CSSProperties = { border: '1px solid var(--border-color,#d6cedd)', background: 'var(--surface,#fff)', color: 'inherit', borderRadius: 14, padding: '12px 14px', width: '100%', minWidth: 0 }
const button: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, borderRadius: 14, padding: '11px 16px', cursor: 'pointer', border: '1px solid #ddd0e4', fontWeight: 750 }

export default function BathServices() {
  const { hasPermission } = usePermissions()
  const canEdit = hasPermission('products.update') && hasPermission('products.price')
  const canCreate = canEdit && hasPermission('products.create') && hasPermission('products.view')
  const [data, setData] = useState<Data>({ rates: [], products: [], services: [] })
  const [species, setSpecies] = useState<Species>('DOG')
  const [service, setService] = useState<ServiceKey>('bath')
  const [forms, setForms] = useState<Record<string, Form>>({})
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [serviceSearch, setServiceSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const [creating, setCreating] = useState(false)
  const [loadingCategories, setLoadingCategories] = useState(false)
  const [categories, setCategories] = useState<Category[]>([])
  const [draft, setDraft] = useState<NewServiceForm>(newServiceBlank)
  const services = data.services
  const currentService = services.find(item => item.id === service)
  const selected = forms[keyOf(service, species)] ?? { ...blank(), productId: currentService?.productId ?? '' }
  const visibleServices = services.filter(item =>
    normalizeName(item.name).includes(normalizeName(serviceSearch)))
  // Um serviço personalizado tem produto fixo; não ofereça esse produto
  // como base de outro tipo clássico após sua tabela ter sido configurada.
  const classicProducts = data.products.filter(p => p.id === selected.productId ||
    !data.rates.some(rate => rate.productId === p.id && rate.serviceKey.startsWith('custom_')))
  const preview = useMemo(() => sizes.reduce((n, s) => n + (Number(selected.prices[s.id]) || 0), 0), [selected])

  const load = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const { data: result } = await api.get<Data>('/bath/rates')
      if (!Array.isArray(result.services)) {
        setError('A API está desatualizada. Reinicie a API do Fofuxos antes de configurar os serviços.')
        return null
      }
      setData(result)
      setService(previous => result.services.some(item => item.id === previous) ? previous : 'bath')
      const next: Record<string, Form> = {}
      for (const item of result.rates) {
        const k = keyOf(item.serviceKey, item.species ?? 'DOG')
        if (!next[k]) next[k] = blank()
        next[k].productId = item.productId
        next[k].prices[item.size] = String(item.unitPrice ?? item.product.salePrice)
      }
      setForms(next)
      return result
    } catch (err) { setError(getApiError(err)); return null }
    finally { setBusy(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  function updateForm(change: (form: Form) => Form) {
    const k = keyOf(service, species)
    setForms(previous => ({ ...previous, [k]: change(previous[k] ?? { ...blank(), productId: currentService?.productId ?? '' }) }))
    setOk('')
  }
  async function save() {
    if (!canEdit || saving || creating || !currentService) return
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
      const refreshed = await load()
      if (refreshed) setOk(`Tabela de ${currentService?.name} para ${species === 'DOG' ? 'cães' : 'gatos'} salva com os quatro portes.`)
    } catch (err) { setError(getApiError(err)) }
    finally { setSaving(false) }
  }
  async function openNewService() {
    if (!canCreate || creating || saving) return
    setDraft(newServiceBlank()); setAdding(true); setLoadingCategories(true); setCategories([])
    setError(''); setOk('')
    try {
      const { data: options } = await api.get<{ categories: Category[] }>('/products/options')
      setCategories(options.categories)
      if (options.categories.length === 1) setDraft(previous => ({ ...previous, categoryId: options.categories[0].id }))
    } catch (err) { setError(getApiError(err)) }
    finally { setLoadingCategories(false) }
  }

  async function createService() {
    if (!canCreate || creating || loadingCategories) return
    const name = draft.name.trim().replace(/\s+/g, ' ')
    if (name.length < 2 || name.length > 150) { setError('Informe um nome de serviço com 2 a 150 caracteres.'); return }
    if (!draft.categoryId || !categories.some(item => item.id === draft.categoryId)) { setError('Selecione uma categoria ativa.'); return }
    const normalized = normalizeName(name)
    if (normalized === 'limpar ouvidos' || services.some(item => normalizeName(item.name) === normalized) ||
      data.products.some(item => normalizeName(item.name) === normalized)) {
      setError('Já existe um item com esse nome. Selecione o serviço existente ou ajuste seu nome em Cadastros → Produtos.')
      return
    }
    setCreating(true); setError(''); setOk('')
    try {
      // Reutiliza o cadastro oficial; a API aplica as mesmas permissões,
      // regras, categoria, código automático e auditoria dos demais produtos.
      const { data: created } = await api.post<Product>('/products', {
        name, description: draft.description.trim() || null, categoryId: draft.categoryId,
        isService: true, controlStock: false, unit: 'UN', saleType: 'UNIT', usageType: 'RETAIL',
      })
      setAdding(false); setDraft(newServiceBlank()); setServiceSearch('')
      const refreshed = await load()
      const item = refreshed?.services.find(entry => entry.productId === created.id)
      if (item) {
        setService(item.id)
        setOk(`Serviço "${created.name}" cadastrado. Configure agora os preços por espécie e porte.`)
      } else if (refreshed) {
        setError('Serviço criado no catálogo, mas ainda não apareceu na lista. Atualize a tela e confira o cadastro do produto.')
      }
    } catch (err) { setError(getApiError(err)) }
    finally { setCreating(false) }
  }

  return <div className="bath-services-page" style={{ padding: '28px clamp(16px,3vw,40px)', maxWidth: 1360, margin: 'auto', color: 'inherit' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 18, marginBottom: 24 }}>
      <div><div style={{ fontWeight: 800, letterSpacing: 2, fontSize: 11, color: '#AD4679' }}>FOFUXOS · ATENDIMENTOS</div>
        <h1 style={{ fontSize: 30, fontWeight: 850, margin: '6px 0' }}>Montagem de serviços</h1>
        <p style={{ opacity: .72, margin: 0 }}>Um cadastro por serviço. Preços diferentes para cães, gatos e cada porte.</p>
      </div>
      <button type="button" style={button} disabled={busy || saving || creating} onClick={() => void load()}><RefreshCw size={17}/> Atualizar</button>
    </header>
    <div style={{ ...card, marginBottom: 22, background: 'var(--surface-secondary,#fbf6fa)' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}><PawPrint color="#AD4679"/><strong>Como cadastrar sem repetir produtos</strong></div>
      <p style={{ margin: 0, lineHeight: 1.6, fontSize: 14 }}>Os seis serviços originais continuam disponíveis. Use <strong>Novo serviço</strong> para cadastrar outros diretamente nesta tela e configure seus preços por espécie e porte. Serviços já cadastrados em <Link to="/produtos" style={{ color: '#AD4679', fontWeight: 800 }}>Cadastros → Produtos</Link> também aparecem aqui, sem duplicar o cadastro. Para editar ou inativar um serviço personalizado, utilize o cadastro de produtos.</p>
    </div>
    {error && <div role="alert" style={{ padding: 14, borderRadius: 14, background: '#fff0f1', color: '#922d45', marginBottom: 16 }}><AlertCircle size={16} style={{ display: 'inline' }}/> {error}</div>}
    {ok && <div role="status" style={{ padding: 14, borderRadius: 14, background: '#e8f8f0', color: '#176c4d', marginBottom: 16 }}><CheckCircle2 size={16} style={{ display: 'inline' }}/> {ok}</div>}
    {adding && <section aria-labelledby="new-bath-service-title" style={{ ...card, marginBottom: 18 }}>
      <form onSubmit={event => { event.preventDefault(); void createService() }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Plus size={21} color="#AD4679"/><h2 id="new-bath-service-title" style={{ fontSize: 20, margin: 0 }}>Novo serviço</h2>
        </div>
        <p style={{ fontSize: 13, opacity: .78, margin: '0 0 16px' }}>Cadastre o serviço uma vez. Os valores serão configurados na tabela após salvar.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14 }}>
          <label style={{ fontWeight: 700 }}>Nome do serviço
            <input autoFocus required maxLength={150} value={draft.name} onChange={event => setDraft(previous => ({ ...previous, name: event.target.value }))}
              placeholder="Ex.: Tosa higiênica" disabled={creating} style={{ ...field, marginTop: 8 }}/>
          </label>
          <label style={{ fontWeight: 700 }}>Categoria
            <select required value={draft.categoryId} onChange={event => setDraft(previous => ({ ...previous, categoryId: event.target.value }))}
              disabled={creating || loadingCategories} style={{ ...field, marginTop: 8 }}>
              <option value="">{loadingCategories ? 'Carregando categorias...' : 'Selecione a categoria'}</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
            {!loadingCategories && !categories.length && <small style={{ display: 'block', marginTop: 6 }}>Cadastre uma categoria ativa em <Link to="/categorias">Categorias</Link>.</small>}
          </label>
        </div>
        <label style={{ display: 'block', marginTop: 14, fontWeight: 700 }}>Descrição (opcional)
          <input maxLength={2000} value={draft.description} onChange={event => setDraft(previous => ({ ...previous, description: event.target.value }))}
            placeholder="Detalhes do serviço" disabled={creating} style={{ ...field, marginTop: 8 }}/>
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
          <button type="button" style={{ ...button, background: 'var(--surface-secondary,#f5f2f6)', color: 'inherit' }} disabled={creating || loadingCategories} onClick={() => { setAdding(false); setError('') }}>Cancelar</button>
          <button type="submit" disabled={creating || loadingCategories || !categories.length || !draft.name.trim() || !draft.categoryId}
            style={{ ...button, border: 'none', background: '#168a5d', color: '#fff' }}><Save size={17}/> {creating ? 'Cadastrando...' : 'Cadastrar serviço'}</button>
        </div>
      </form>
    </section>}
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 265px) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
      <nav aria-label="Tipos de serviço" style={{ ...card, padding: 12, display: 'grid', gap: 8, minWidth: 0 }}>
        {canCreate && <button type="button" onClick={() => void openNewService()} disabled={!services.length || busy || saving || creating || adding}
          style={{ ...button, justifyContent: 'center', background: '#AD4679', color: '#fff', borderColor: '#AD4679' }}><Plus size={18}/> Novo serviço</button>}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'inherit' }}>
          <Search size={17} style={{ flexShrink: 0 }}/>
          <input aria-label="Pesquisar serviço" placeholder="Pesquisar serviço" value={serviceSearch} onChange={event => setServiceSearch(event.target.value)}
            style={{ ...field, padding: '9px 10px', fontSize: 13 }}/>
        </label>
        <div style={{ display: 'grid', gap: 6, maxHeight: 560, overflowY: 'auto', overflowX: 'hidden' }}>
          {visibleServices.map(s => <button type="button" key={s.id} aria-pressed={service === s.id}
            onClick={() => { setService(s.id); setError(''); setOk('') }} disabled={saving || creating}
            style={{ border: 'none', textAlign: 'left', padding: 14, borderRadius: 14, cursor: 'pointer', background: service === s.id ? '#AD4679' : 'transparent', color: service === s.id ? 'white' : 'inherit', overflowWrap: 'anywhere' }}>
            <strong style={{ display: 'block' }}>{s.name}</strong><small style={{ opacity: .78 }}>{s.hint}</small>
          </button>)}
          {!visibleServices.length && <small style={{ opacity: .72, padding: 12 }}>{busy ? 'Carregando serviços...' : 'Nenhum serviço encontrado.'}</small>}
        </div>
      </nav>
      <section style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}><Scissors size={21} color="#AD4679"/><h2 style={{ fontSize: 22, margin: 0 }}>{currentService?.name ?? 'Selecione um serviço'}</h2></div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 22 }}>
          {(['DOG','CAT'] as const).map(s => <button key={s} type="button" disabled={saving || creating} onClick={() => { setSpecies(s); setError(''); setOk('') }}
            style={{ ...button, background: species === s ? '#AD4679' : 'var(--surface-secondary,#f5f2f6)', color: species === s ? '#fff' : 'inherit', borderColor: species === s ? '#AD4679' : 'var(--border-color,#ddd)' }}>{s === 'DOG' ? '🐶 Cães' : '🐱 Gatos'}</button>)}
        </div>
        <label htmlFor="base-service" style={{ display: 'block', fontWeight: 750, marginBottom: 8 }}>Item base do catálogo</label>
        <select id="base-service" value={selected.productId} disabled={!canEdit || busy || saving || creating || !!currentService?.productId} style={{ ...field, marginBottom: 20 }}
          onChange={e => updateForm(f => ({ ...f, productId: e.target.value, prices: sizes.every(s => !f.prices[s.id]) ? Object.fromEntries(sizes.map(s => [s.id, data.products.find(p => p.id === e.target.value)?.salePrice ?? ''])) as Record<Size,string> : f.prices }))}>
          <option value="">Selecione o produto/serviço base</option>{(currentService?.productId ? data.products.filter(p => p.id === currentService.productId) : classicProducts).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <h3 style={{ fontSize: 16, margin: '0 0 12px' }}>Preços por porte</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 22 }}>
          {sizes.map((s, i) => <label key={s.id} style={{ borderRadius: 18, padding: 15, border: '1px solid var(--border-color,#e3d9e8)', background: 'var(--surface-secondary,#f9f6fa)' }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 800, marginBottom: 8 }}>{s.name}</span>
            <span style={{ display: 'block', fontSize: 11, opacity: .7, marginBottom: 8 }}>{['Até 10 kg','Até 25 kg','Até 40 kg','Acima de 40 kg'][i]}</span>
            <span style={{ display: 'block', fontSize: 12, marginBottom: 5 }}>Valor em R$</span>
            <input type="text" inputMode="decimal" disabled={!canEdit || !currentService || saving || creating} value={selected.prices[s.id]} placeholder="0,00" style={field}
              onChange={e => updateForm(f => ({ ...f, prices: { ...f.prices, [s.id]: e.target.value } }))}/>
          </label>)}
        </div>
        <div style={{ padding: 16, background: 'var(--surface-secondary,#f6f2f8)', borderRadius: 16, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div><strong>4 preços para {species === 'DOG' ? 'cães' : 'gatos'}</strong><div style={{ fontSize: 12, opacity: .72 }}>Cada atendimento recebe o preço do porte correspondente. Soma de referência: {money(preview)}.</div></div>
          <button type="button" disabled={!canEdit || !currentService || busy || saving || creating} onClick={() => void save()} style={{ ...button, border: 'none', background: '#168a5d', color: '#fff', opacity: !canEdit || !currentService || busy || saving || creating ? .6 : 1 }}><Save size={17}/> {saving ? 'Salvando...' : 'Salvar tabela'}</button>
        </div>
        <p style={{ fontSize: 12, opacity: .72, lineHeight: 1.6, marginBottom: 0 }}><Droplets size={14} style={{ display: 'inline', marginRight: 5 }}/>Shampoo e condicionador são consumos internos separados, com baixa no estoque. O preço do serviço é congelado quando o atendimento é aberto. Não é necessário criar quatro produtos para cada porte.</p>
      </section>
    </div>
  </div>
}
