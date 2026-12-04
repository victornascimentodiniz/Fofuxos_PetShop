import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api'
import PosConfirmDialog from './PosConfirmDialog'
import './fofuxos-20-30.css'
import { CheckCircle2, Clock3, Droplets, PawPrint, Plus, RefreshCw, Scissors, Settings2, Sparkles, Dog, Cat, X } from 'lucide-react'

type Bay = { id: string; number: number; name: string | null }
type Pet = { id: string; name: string; species: string; breed: string | null; weightKg: string | null; coat: string | null; allergies: string | null; careNotes: string | null; customer: { name: string; phone: string | null } }
type Product = { id: string; name: string; unit: 'ML' | 'L'; currentStock: string; costPrice: string }
type Consumption = { id: string; quantityMl: string; product: { name: string; unit: string } }
type Visit = { id: string; petId: string; bayId: string | null; fulfillmentMode: 'PICKUP' | 'DELIVERY'; status: 'WAITING' | 'IN_PROGRESS' | 'READY'; pet: Pet; bath: boolean; grooming: boolean; nails: boolean; perfume: boolean; ears: boolean; hydration: boolean; notes: string | null; consumptions: Consumption[]; lines: {id:string;name:string;unitPrice:string;serviceKey:string}[]; sale: {id:string;number:number;totalAmount:string}|null; createdAt: string }
type Board = { bays: Bay[]; visits: Visit[] }
type ServiceKey = 'bath' | 'grooming' | 'nails' | 'perfume' | 'ears' | 'hydration'
const serviceNames: Record<ServiceKey, string> = { bath: 'Banho', grooming: 'Tosa', nails: 'Corte de unhas', perfume: 'Perfume', ears: 'Limpar ouvidos', hydration: 'Hidratação' }
const labels: Record<Visit['status'], string> = { WAITING: 'Aguardando', IN_PROGRESS: 'Em atendimento', READY: 'Pronto' }
const porte = (weight: string | null) => weight == null ? 'Porte não informado' : Number(weight) <= 10 ? 'Pequeno porte' : Number(weight) <= 25 ? 'Médio porte' : Number(weight) <= 40 ? 'Grande porte' : 'Porte gigante'
const msg = (e: unknown) => e instanceof Error ? e.message : 'Não foi possível concluir a operação.'
const defaultServices: Record<ServiceKey,boolean> = { bath: true, grooming: false, nails: false, perfume: false, ears: false, hydration: false }

export default function BathBoard({ terminalCode, canOperate, onGoDeliveries }: { terminalCode: string; canOperate: boolean; onGoDeliveries: () => void }) {
  const [board, setBoard] = useState<Board>({ bays: [], visits: [] })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pets, setPets] = useState<Pet[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [chosenPetId, setChosenPetId] = useState('')
  const [chosenBayId, setChosenBayId] = useState('')
  const [services, setServices] = useState(defaultServices)
  const [notes, setNotes] = useState('')
  const [manualSize, setManualSize] = useState('SMALL')
  const [fulfillmentMode, setFulfillmentMode] = useState<'PICKUP'|'DELIVERY'>('PICKUP')
  const [bayCount, setBayCount] = useState('1')
  const [newVisit, setNewVisit] = useState(false)
  const [showBaySettings, setShowBaySettings] = useState(false)
  const [baySettingsError, setBaySettingsError] = useState('')
  const [productId, setProductId] = useState('')
  const [quantityMl, setQuantityMl] = useState('20')
  const [consumptionKey, setConsumptionKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [visitConfirmation, setVisitConfirmation] = useState<{ status: 'CANCELLED' | 'DELIVERED'; bayId?: string | null } | null>(null)
  const [report, setReport] = useState<{ visits: number; products: { productId: string; name: string; quantityMl: number; cost: number }[] } | null>(null)
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0,7))
  const [showReport, setShowReport] = useState(false)
  const selected = board.visits.find(v => v.id === selectedId) ?? null
  const occupiedBays = useMemo(() => new Set(board.visits.map(v => v.bayId)), [board.visits])
  const freeBays = board.bays.filter(b => !occupiedBays.has(b.id))
  const isFormValid = !!chosenPetId && Object.values(services).some(Boolean)

  const refresh = useCallback(async () => {
    setLoading(true)
    try { setBoard(await api<Board>('GET',`/bath/board?terminalCode=${encodeURIComponent(terminalCode)}`)); setError('') }
    catch (e) { setError(msg(e)) }
    finally { setLoading(false) }
  }, [terminalCode])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { if (newVisit) void api<Pet[]>('GET',`/bath/pets?search=${encodeURIComponent(search)}`).then(setPets).catch(e=>setError(msg(e))) }, [newVisit, search])
  useEffect(() => { if (selected) void api<Product[]>('GET',`/bath/products?search=${encodeURIComponent(productSearch)}`).then(setProducts).catch(e=>setError(msg(e))) }, [selectedId, productSearch, selected?.id])

  async function action(fn: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setNotice('')
    try { await fn(); await refresh(); setNotice(success); return true }
    catch(e) { setError(msg(e)); return false }
    finally { setBusy(false) }
  }
  function openBaySettings() {
    setBaySettingsError('');
    setBayCount(String(board.bays.length || 1));
    setShowBaySettings(true);
    setShowReport(false);
  }
  async function saveBaySettings() {
    const count = Number(bayCount);
    if (!/^\d+$/.test(bayCount) || !Number.isInteger(count) || count < 1 || count > 999) {
      setBaySettingsError('A quantidade de baias deve ser um número inteiro entre 1 e 999.');
      return;
    }
    setBaySettingsError('');
    setBusy(true);
    try {
      await api('POST', '/bath/bays/configure', { count });
      const refreshed = await api<Board>('GET', `/bath/board?terminalCode=${encodeURIComponent(terminalCode)}`);
      setBoard(refreshed);
      setNotice(`${count} baias configuradas. Numeração automática de 01 a ${String(count).padStart(2, '0')}.`);
      setShowBaySettings(false);
    } catch (e) {
      setBaySettingsError(msg(e));
    } finally {
      setBusy(false);
    }
  }


  async function createVisit() {
    if (!isFormValid) return
    const payload = { terminalCode, fulfillmentMode, petId: chosenPetId, bayId: chosenBayId || null, ...services, notes, ...(selectedPet?.weightKg==null?{size:manualSize}:{}) }
    if (await action(()=>api('POST','/bath/visits',payload),'Atendimento criado.')) {
      setNewVisit(false);setFulfillmentMode('PICKUP'); setServices(defaultServices); setChosenPetId('');setChosenBayId('');setNotes('');setSearch('')
    }
  }
  async function updateFulfillment(mode: 'PICKUP'|'DELIVERY') {
    if (!selected || mode === selected.fulfillmentMode) return
    await action(() => api('POST', `/bath/visits/${selected.id}/fulfillment`, { terminalCode, fulfillmentMode: mode }), 'Modalidade de retirada atualizada.')
  }
  async function priceExisting() {
    if (!selected || selected.lines?.length) return
    const size = selected.pet.weightKg == null ? window.prompt('Porte: SMALL, MEDIUM, LARGE ou GIANT', 'SMALL') : undefined
    if (selected.pet.weightKg == null && !size) return
    await action(()=>api('POST',`/bath/visits/${selected.id}/price`,{size}),'Serviços precificados para o atendimento.')
  }
  async function updateVisit(status: Visit['status'] | 'DELIVERED' | 'CANCELLED', bayId?: string | null, approved = false) {
    if (!selected) return
    if (!approved && (status === 'CANCELLED' || status === 'DELIVERED')) { setVisitConfirmation({ status, bayId }); return }
    if (await action(()=>api('POST',`/bath/visits/${selected.id}/status`,{status,...(bayId!==undefined?{bayId}:{})}),'Atendimento atualizado.')) {
      if (status === 'DELIVERED' || status === 'CANCELLED') setSelectedId(null)
    }
  }
  async function addConsumption() {
    if (!selected || !productId) { setError('Selecione o produto utilizado.'); return }
    const amount = Number(quantityMl.replace(',','.'))
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000 || Math.round(amount*1000)!==amount*1000) { setError('Quantidade inválida (mL).'); return }
    // Mesma chave é reutilizada se a conexão cair. Alterações de formulário geram uma nova chave.
    const key = consumptionKey ?? crypto.randomUUID()
    setConsumptionKey(key)
    if (await action(()=>api('POST',`/bath/visits/${selected.id}/consumption`,{requestKey:key,productId,quantityMl:amount}),`${amount} mL registrados e baixados do estoque.`)) {
      setConsumptionKey(null); setQuantityMl('20'); setProductId('')
    }
  }
  async function loadReport() {
    if (!/^\d{4}-\d{2}$/.test(reportMonth)) return
    const [y,m] = reportMonth.split('-').map(Number)
    const last = new Date(Date.UTC(y,m,0)).getUTCDate()
    await action(async()=>{setReport(await api('GET',`/bath/report?from=${reportMonth}-01&to=${reportMonth}-${String(last).padStart(2,'0')}`))},'Relatório atualizado.')
  }
  const selectedPet = pets.find(p => p.id === chosenPetId)
  const selectedProduct = products.find(p => p.id === productId)
  const suggested = selectedPet?.weightKg == null ? 20 : Number(selectedPet.weightKg) <= 10 ? 10 : Number(selectedPet.weightKg) <= 25 ? 20 : Number(selectedPet.weightKg) <= 40 ? 35 : 55

  return <div className="bath-central">
    <PosConfirmDialog open={!!visitConfirmation} intent={visitConfirmation?.status === 'CANCELLED' ? 'warning' : 'success'} title={visitConfirmation?.status === 'CANCELLED' ? 'Cancelar atendimento?' : 'Confirmar retirada do pet?'} summary={selected?.pet.name} description={visitConfirmation?.status === 'CANCELLED' ? 'O atendimento será cancelado. Confira o histórico do consumo antes de continuar.' : 'Confirma que o pet foi entregue ao tutor? A baia será liberada.'} warning={visitConfirmation?.status === 'CANCELLED' ? 'Produtos já consumidos não são devolvidos automaticamente ao estoque.' : undefined} confirmText={visitConfirmation?.status === 'CANCELLED' ? 'Confirmar cancelamento' : 'Confirmar retirada'} onCancel={()=>setVisitConfirmation(null)} onConfirm={()=>{ const task=visitConfirmation;setVisitConfirmation(null);if(task)void updateVisit(task.status, task.bayId, true) }} />
    <div className="bath-heading"><div><span className="bath-kicker">ATENDIMENTO PET • GESTÃO DE BAIAS</span><h2>Central de Banho e Tosa</h2><p>Organize os pets, acompanhe os serviços e registre o consumo de insumos.</p></div><div className="bath-actions"><button className="bath-btn bath-outline" disabled={loading} onClick={()=>void refresh()}><RefreshCw size={16}/> Atualizar</button><button className="bath-btn bath-outline" onClick={()=>{setShowReport(v=>!v);setSelectedId(null)}}><Droplets size={16}/> Consumo mensal</button><button className="bath-btn bath-outline bath-settings-trigger" type="button" title="Configurar quantidade de baias" aria-label="Configurações de Banho e Tosa" onClick={openBaySettings}><Settings2 size={17}/> Configurações</button><button className="bath-btn bath-green" disabled={!canOperate} onClick={()=>{setNewVisit(true);setShowReport(false)}}><Plus size={17}/> Novo atendimento</button></div></div>
    {error && <div className="bath-alert bath-error">{error}<button title="Fechar" onClick={()=>setError('')}><X size={16}/></button></div>}
    {notice && <div className="bath-alert bath-notice">{notice}<button title="Fechar" onClick={()=>setNotice('')}><X size={16}/></button></div>}
    
    <div className="bath-stats"><div><span>Total de baias</span><strong>{board.bays.length}</strong></div><div><span>Baias ocupadas</span><strong>{occupiedBays.size}</strong></div><div><span>Pets aguardando</span><strong>{board.visits.filter(v=>v.status==='WAITING').length}</strong></div><div><span>Prontos para retirada</span><strong>{board.visits.filter(v=>v.status==='READY').length}</strong></div></div>
    {showReport ? <section className="bath-panel bath-report"><h3>Relatório de consumo por produto</h3><div className="bath-strip"><label>Mês <input type="month" value={reportMonth} onChange={e=>setReportMonth(e.target.value)}/></label><button className="bath-btn bath-green" onClick={()=>void loadReport()}>Consultar</button></div>{report ? <><p>{report.visits} atendimentos registrados no período.</p><div className="bath-report-table"><div className="bath-report-header"><b>Insumo</b><b>Consumo</b><b>Custo estimado</b></div>{report.products.map(p=><div key={p.productId}><span>{p.name}</span><strong>{p.quantityMl.toLocaleString('pt-BR')} mL</strong><strong>{p.cost.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div>)}{report.products.length===0&&<p>Nenhum consumo registrado neste mês.</p>}</div></> : <p>Escolha um mês e clique em Consultar.</p>}</section> : <div className="bath-layout"><section className="bath-bays"><div className="bath-sectiontitle"><h3>Baias</h3><span>{freeBays.length} disponíveis</span></div><div className="bath-grid">{board.bays.map(b=>{const v=board.visits.find(v=>v.bayId===b.id);return <button type="button" key={b.id} onClick={()=>{setSelectedId(v?.id||null);if(!v){setChosenBayId(b.id);setNewVisit(true)}}} className={'bath-bay '+(v?`bath-${v.status.toLowerCase()}`:'bath-free')+(selectedId===v?.id?' bath-selected':'')}><span className="bath-baytop">BAIA {String(b.number).padStart(2,'0')} {v?<PawPrint size={19}/>:<CheckCircle2 size={19}/>}</span><span className="stitch-bay-identity"><span className="stitch-bay-avatar">{v ? (v.pet.species.toUpperCase()==='CAT'?<Cat size={26}/>:<Dog size={26}/>) : <PawPrint size={24}/>}</span><strong>{v?.pet.name || 'Disponível'}</strong></span><small>{v ? `${porte(v.pet.weightKg)} · ${v.grooming?'Banho e tosa':'Banho'}` : 'Pronta para receber'}</small><span className="bath-state">{v?labels[v.status]:'Livre'}</span></button>})}{board.bays.length===0&&<div className="bath-empty">Nenhuma baia configurada. Clique na <b>engrenagem Configurações</b>, informe a quantidade e salve.</div>}</div><div className="bath-sectiontitle" style={{marginTop:24}}><h3>Atendimentos sem baia</h3></div><div className="bath-list">{board.visits.filter(v=>!v.bayId).map(v=><button key={v.id} className="bath-listrow" onClick={()=>setSelectedId(v.id)}><PawPrint size={17}/><strong>{v.pet.name}</strong><span>{labels[v.status]}</span></button>)}{!board.visits.some(v=>!v.bayId)&&<small>Nenhum atendimento aguardando baia.</small>}</div></section>
    <section className="bath-panel bath-detail">{selected ? <><div className="bath-detailtop"><div><span>ATENDIMENTO SELECIONADO</span><h3>{selected.pet.name}</h3><p>Tutor: {selected.pet.customer.name} · {selected.pet.breed||selected.pet.species}</p></div><button className="bath-icon" onClick={()=>setSelectedId(null)} aria-label="Fechar"><X size={18}/></button></div><div className="bath-badges"><span>{labels[selected.status]}</span><span>{porte(selected.pet.weightKg)}{selected.pet.weightKg ? ` · ${selected.pet.weightKg} kg` : ''}</span></div>{(selected.pet.allergies||selected.pet.careNotes)&&<div className="bath-care"><strong>⚠ Cuidados e alergias</strong><p>{selected.pet.allergies} {selected.pet.careNotes}</p></div>}<h4>Serviços solicitados</h4><div className="bath-chips">{(Object.keys(serviceNames) as ServiceKey[]).filter(k=>selected[k]).map(k=><span key={k}><CheckCircle2 size={13}/>{serviceNames[k]}</span>)}</div>{selected.notes&&<p className="bath-observation">{selected.notes}</p>}
      <div className="bath-payment-summary"><h4>Resumo dos serviços</h4>{!selected.lines?.length && <button type="button" className="bath-btn bath-green" disabled={busy} onClick={()=>void priceExisting()}>Definir preços deste atendimento anterior</button>}{(selected.lines||[]).map(line=><div key={line.id}><span>{line.name}</span><strong>{Number(line.unitPrice).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div>)}<div className="bath-payment-total"><b>Total de serviços</b><strong>{(selected.lines||[]).reduce((n,l)=>n+Number(l.unitPrice),0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div><p>{selected.sale?`Pago na venda #${selected.sale.number}. Pode entregar o pet.`:selected.status==='READY'?'Pronto: para retirada, inclua no caixa; para entrega externa, abra Entregas e Recebimentos.':'O pagamento será feito na Frente de Caixa depois de pronto.'}</p><small>Shampoo e insumos utilizados são custo interno e não são cobrados separadamente.</small></div>
      <h4>Retirada ou entrega</h4>
      <div className="bath-fulfillment-panel"><div className="bath-mode-buttons"><button type="button" className={'bath-btn '+(selected.fulfillmentMode==='PICKUP'?'bath-green':'bath-outline')} disabled={busy||!canOperate||!!selected.sale} onClick={()=>void updateFulfillment('PICKUP')}>Retirada no balcão</button><button type="button" className={'bath-btn '+(selected.fulfillmentMode==='DELIVERY'?'bath-green':'bath-outline')} disabled={busy||!canOperate||!!selected.sale} onClick={()=>void updateFulfillment('DELIVERY')}>Entrega externa</button></div><small>{selected.fulfillmentMode==='DELIVERY'?'Ao ficar pronto, este pet aparecerá na lista Prontos para entrega.':'O tutor buscará o pet no estabelecimento.'}</small>{selected.fulfillmentMode==='DELIVERY'&&selected.status==='READY'&&<button type="button" className="bath-btn bath-blue" onClick={onGoDeliveries}><Plus size={15}/> Abrir preparação da entrega</button>}</div>
      <h4>Andamento</h4><div className="bath-steps">{selected.status==='WAITING'&&<button className="bath-btn bath-blue" disabled={busy} onClick={()=>void updateVisit('IN_PROGRESS')}><Clock3 size={16}/> Iniciar atendimento</button>}{selected.status==='IN_PROGRESS'&&<button className="bath-btn bath-green" disabled={busy} onClick={()=>void updateVisit('READY')}><CheckCircle2 size={16}/> Marcar como pronto</button>}{selected.status==='READY'&&<><button className="bath-btn bath-green" disabled={busy||!selected.sale} onClick={()=>void updateVisit('DELIVERED')}><CheckCircle2 size={16}/> {selected.sale?'Entregar pet':'Aguardando pagamento'}</button><button className="bath-btn bath-outline" disabled={busy} onClick={()=>void updateVisit('IN_PROGRESS')}>Retomar</button></>}{selected.status==='WAITING'&&<button className="bath-btn bath-outline" disabled={busy} onClick={()=>void updateVisit('CANCELLED')}>Cancelar atendimento</button>}</div>
      <h4>Baia do atendimento</h4><div className="bath-strip"><select value={selected.bayId||''} onChange={e=>void updateVisit(selected.status,e.target.value||null)} disabled={busy}><option value="">Sem baia</option>{board.bays.filter(b=>!occupiedBays.has(b.id)||b.id===selected.bayId).map(b=><option key={b.id} value={b.id}>Baia {String(b.number).padStart(2,'0')}</option>)}</select></div>
      <h4>Consumo de produtos (mL)</h4><p className="bath-hint">Informe a quantidade utilizada de cada produto. A confirmação desconta o estoque; produtos em litros são convertidos automaticamente.</p><div className="bath-form"><input value={productSearch} onChange={e=>{setProductSearch(e.target.value);setProductId('');setConsumptionKey(null)}} placeholder="Filtrar shampoo ou condicionador..."/><select value={productId} onChange={e=>{setProductId(e.target.value);setConsumptionKey(null)}}><option value="">Selecione um produto</option>{products.map(p=><option value={p.id} key={p.id}>{p.name} · {p.currentStock} {p.unit}</option>)}</select><label>Quantidade utilizada (mL)<input type="number" min="1" max="100000" step="1" value={quantityMl} onChange={e=>{setQuantityMl(e.target.value);setConsumptionKey(null)}} /></label>{selectedProduct&&<small>Disponível: {selectedProduct.currentStock} {selectedProduct.unit}. Registre o consumo real ou estimado.</small>}<button className="bath-btn bath-green" disabled={busy||!productId||selected.status==='WAITING'} onClick={()=>void addConsumption()}><Droplets size={16}/> Confirmar baixa do estoque</button></div><div className="bath-used">{selected.consumptions.map(c=><div key={c.id}><span>{c.product.name}</span><strong>{c.quantityMl} mL</strong></div>)}{selected.consumptions.length===0&&<small>Nenhum insumo consumido neste atendimento.</small>}</div>
    </> : <div className="bath-placeholder"><Scissors size={44}/><h3>Selecione uma baia ocupada</h3><p>Veja o pet, os serviços solicitados e acompanhe cada etapa do banho.</p><Sparkles size={21}/></div>}</section></div>}
    {showBaySettings && <div className="bath-overlay" onKeyDown={e=>{if(e.key==='Escape'&&!busy)setShowBaySettings(false)}}>
      <section className="bath-modal bath-settings-modal" role="dialog" aria-modal="true" aria-labelledby="bath-settings-title">
        <div className="bath-modalhead"><div><span>CONFIGURAÇÕES · BANHO E TOSA</span><h3 id="bath-settings-title"><Settings2 size={22}/> Quantidade de baias</h3></div><button type="button" className="bath-icon" aria-label="Fechar configurações" disabled={busy} onClick={()=>setShowBaySettings(false)}><X size={18}/></button></div>
        <p className="bath-settings-intro">Defina quantas baias existem fisicamente no pet shop. O sistema cria a sequência automaticamente, sem cadastro individual.</p>
        <label htmlFor="bath-settings-count">Total de baias
          <input id="bath-settings-count" type="number" inputMode="numeric" min="1" max="999" step="1" autoFocus value={bayCount} disabled={busy} onChange={e=>setBayCount(e.target.value)}/>
        </label>
        <div className="bath-settings-preview"><PawPrint size={20}/><div><strong>{/^\d+$/.test(bayCount)&&Number(bayCount)>=1&&Number(bayCount)<=999?`Baias 01 a ${String(Number(bayCount)).padStart(2,'0')}`:'Informe uma quantidade válida'}</strong><small>Hoje estão configuradas {board.bays.length} baias. Os números não podem ser editados individualmente.</small></div></div>
        {baySettingsError && <p className="bath-settings-error" role="alert">{baySettingsError}</p>}
        {/^\d+$/.test(bayCount)&&Number(bayCount)<board.bays.length&&<p className="bath-settings-warning">Ao reduzir a quantidade, baias acima do novo limite serão ocultadas. Se alguma estiver ocupada, a alteração será bloqueada até a liberação.</p>}
        <div className="bath-modalactions"><button type="button" className="bath-btn bath-outline" disabled={busy} onClick={()=>setShowBaySettings(false)}>Cancelar</button><button type="button" className="bath-btn bath-green" disabled={busy||!/^\d+$/.test(bayCount)||Number(bayCount)<1||Number(bayCount)>999} onClick={()=>void saveBaySettings()}><CheckCircle2 size={17}/> {busy?'Salvando...':'Salvar configurações'}</button></div>
      </section>
    </div>}
    {newVisit&&<div className="bath-overlay"><div className="bath-modal"><div className="bath-modalhead"><div><span>NOVO ATENDIMENTO</span><h3>Receber um pet</h3></div><button className="bath-icon" onClick={()=>setNewVisit(false)}><X/></button></div><label>Pesquisar pet ou tutor<input autoFocus value={search} onChange={e=>{setSearch(e.target.value);setChosenPetId('')}} placeholder="Nome do pet ou responsável"/></label><label>Pet cadastrado<select value={chosenPetId} onChange={e=>setChosenPetId(e.target.value)}><option value="">Selecione o pet</option>{pets.map(p=><option key={p.id} value={p.id}>{p.name} — {p.customer.name} ({p.breed||p.species})</option>)}</select></label>{selectedPet&&<div className="bath-petinfo"><PawPrint size={18}/> {porte(selectedPet.weightKg)} · {selectedPet.weightKg ? `${selectedPet.weightKg} kg` : 'Peso não informado'} · {selectedPet.coat||'Pelo não informado'}{selectedPet.allergies&&<strong> · Atenção: alergias registradas!</strong>}</div>}{selectedPet?.weightKg == null && <label>Porte para cálculo do preço<select value={manualSize} onChange={e=>setManualSize(e.target.value)}><option value="SMALL">Pequeno</option><option value="MEDIUM">Médio</option><option value="LARGE">Grande</option><option value="GIANT">Gigante</option></select></label>}<label>Baia<select value={chosenBayId} onChange={e=>setChosenBayId(e.target.value)}><option value="">Sem baia por enquanto</option>{freeBays.map(b=><option key={b.id} value={b.id}>Baia {String(b.number).padStart(2,'0')}</option>)}</select></label><h4>Como o tutor receberá o pet?</h4><div className="bath-mode-buttons bath-mode-create"><button type="button" className={'bath-btn '+(fulfillmentMode==='PICKUP'?'bath-green':'bath-outline')} onClick={()=>setFulfillmentMode('PICKUP')}>Retirada no balcão</button><button type="button" className={'bath-btn '+(fulfillmentMode==='DELIVERY'?'bath-green':'bath-outline')} onClick={()=>setFulfillmentMode('DELIVERY')}>Entrega externa</button></div><p className="bath-hint">{fulfillmentMode==='DELIVERY'?'Quando estiver pronto, o pet aparecerá em Entregas e Recebimentos para preparar o endereço, entregador e produtos extras.':'O tutor buscará o pet no balcão.'}</p><h4>Serviços solicitados</h4><div className="bath-checks">{(Object.keys(serviceNames) as ServiceKey[]).map(k=><label key={k}><input type="checkbox" checked={services[k]} onChange={e=>setServices(old=>({...old,[k]:e.target.checked}))}/>{serviceNames[k]}</label>)}</div><label>Observações<textarea rows={2} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Preferências, cuidados, orientações..." /></label><div className="bath-hint">Referência inicial de shampoo para este porte: cerca de {suggested} mL, ajustável ao uso real. Não há baixa automática ao abrir atendimento.</div><div className="bath-modalactions"><button className="bath-btn bath-outline" onClick={()=>setNewVisit(false)}>Cancelar</button><button className="bath-btn bath-green" disabled={busy||!isFormValid} onClick={()=>void createVisit()}><Plus size={16}/> Registrar atendimento</button></div></div></div>}
  </div>
}
