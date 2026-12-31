import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from './api'
import PosConfirmDialog from './PosConfirmDialog'
import './fofuxos-20-30.css'
import './bath-intake.css'
import BathIntakePicker, { type IntakePet } from './BathIntakePicker'
import { ArrowLeftRight, CheckCircle2, Clock3, Droplets, PawPrint, Plus, RefreshCw, Scissors, Settings2, Sparkles, Dog, Cat, X } from 'lucide-react'

type Bay = { id: string; number: number; name: string | null }
type Pet = { id: string; name: string; species: string; breed: string | null; weightKg: string | null; coat: string | null; allergies: string | null; careNotes: string | null; customer: { name: string; phone: string | null } }
type Product = { id: string; name: string; unit: 'ML' | 'L'; currentStock: string; costPrice: string }
type Consumption = { id: string; quantityMl: string; product: { name: string; unit: string } }
type Visit = { id: string; petId: string; bayId: string | null; fulfillmentMode: 'PICKUP' | 'DELIVERY'; status: 'WAITING' | 'IN_PROGRESS' | 'READY'; pet: Pet; bath: boolean; grooming: boolean; nails: boolean; perfume: boolean; ears: boolean; hydration: boolean; notes: string | null; consumptions: Consumption[]; lines: {id:string;name:string;unitPrice:string;serviceKey:string}[]; sale: {id:string;number:number;totalAmount:string}|null; createdAt: string }
type Board = { bays: Bay[]; visits: Visit[]; occupiedBayIds?: string[] }
type BayTransfer = { visitId: string; fromBayId: string | null; petName: string }
const bayLabel = (bay: Bay | undefined) => bay ? `Baia ${String(bay.number).padStart(2, '0')}` : 'Sem baia'
type ServiceKey = 'bath' | 'grooming' | 'nails' | 'perfume' | 'ears' | 'hydration'
type ServiceOption = { id: string; name: string; prices: { species: string; size: string; unitPrice: string }[] }
const serviceNames: Record<ServiceKey, string> = { bath: 'Banho', grooming: 'Tosa', nails: 'Corte de unhas', perfume: 'Perfume', ears: 'Limpar ouvidos', hydration: 'Hidratação' }
const labels: Record<Visit['status'], string> = { WAITING: 'Aguardando', IN_PROGRESS: 'Em atendimento', READY: 'Pronto' }
const porte = (weight: string | null) => weight == null ? 'Porte não informado' : Number(weight) <= 10 ? 'Pequeno porte' : Number(weight) <= 25 ? 'Médio porte' : Number(weight) <= 40 ? 'Grande porte' : 'Porte gigante'
const msg = (e: unknown) => e instanceof Error ? e.message : 'Não foi possível concluir a operação.'
const defaultServices: Record<string, boolean> = { bath: true }
function serviceSpecies(value: string | undefined): 'DOG' | 'CAT' | null {
  const normalized = value?.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (normalized && ['dog','cao','caes','cachorro','canino','canina'].includes(normalized)) return 'DOG'
  if (normalized && ['cat','gato','gata','felino','felina'].includes(normalized)) return 'CAT'
  return null
}
function serviceSize(weight: string | null, manual: string) {
  return weight == null ? manual : Number(weight) <= 10 ? 'SMALL' : Number(weight) <= 25 ? 'MEDIUM' : Number(weight) <= 40 ? 'LARGE' : 'GIANT'
}
function visitServiceNames(visit: Visit): string[] {
  if (visit.lines?.length) return visit.lines.map(line => line.name)
  // Atendimentos antigos, abertos antes da tabela de preços, ainda usam as flags.
  return (Object.keys(serviceNames) as ServiceKey[]).filter(key => visit[key]).map(key => serviceNames[key])
}
function visitServiceSummary(visit: Visit): string {
  const names = visitServiceNames(visit)
  return names.length > 2 ? names.slice(0, 2).join(' + ') + ` +${names.length - 2}` : names.join(' + ') || 'Serviço'
}

export default function BathBoard({ terminalCode, canOperate, canCreateCustomer, canCreatePet, onGoDeliveries }: { terminalCode: string; canOperate: boolean; canCreateCustomer: boolean; canCreatePet: boolean; onGoDeliveries: () => void }) {
  const [board, setBoard] = useState<Board>({ bays: [], visits: [] })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [productSearch, setProductSearch] = useState('')
  const [selectedPet, setSelectedPet] = useState<IntakePet | null>(null)
  const [intakeStep, setIntakeStep] = useState<1|2>(1)
  const [intakeSaving, setIntakeSaving] = useState(false)
  const intakeBody = useRef<HTMLDivElement>(null)
  const [chosenBayId, setChosenBayId] = useState('')
  const [services, setServices] = useState<Record<string, boolean>>(defaultServices)
  const [serviceOptions, setServiceOptions] = useState<ServiceOption[] | null>(null)
  const [serviceOptionsError, setServiceOptionsError] = useState('')
  const [serviceOptionsRevision, setServiceOptionsRevision] = useState(0)
  const [notes, setNotes] = useState('')
  const [manualSize, setManualSize] = useState('SMALL')
  const [fulfillmentMode, setFulfillmentMode] = useState<'PICKUP'|'DELIVERY'>('PICKUP')
  const [bayCount, setBayCount] = useState('1')
  const [newVisit, setNewVisit] = useState(false)
  const [showBaySettings, setShowBaySettings] = useState(false)
  const [transfer, setTransfer] = useState<BayTransfer | null>(null)
  const [transferDestination, setTransferDestination] = useState('')
  const [transferError, setTransferError] = useState('')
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
  const occupiedBays = useMemo(() => new Set([
    ...(board.occupiedBayIds ?? []),
    ...board.visits.flatMap(v => v.bayId ? [v.bayId] : []),
  ]), [board.visits, board.occupiedBayIds])
  const freeBays = board.bays.filter(b => !occupiedBays.has(b.id))
  const transferVisit = transfer ? board.visits.find(v => v.id === transfer.visitId) : undefined
  const transferIsCurrent = !!transfer && !!transferVisit && transferVisit.bayId === transfer.fromBayId
  const transferTargets = freeBays.filter(b => b.id !== transfer?.fromBayId)
  const transferTargetValid = (transferDestination === 'none' && !!transfer?.fromBayId)
    || transferTargets.some(b => b.id === transferDestination)
  const petSpecies = serviceSpecies(selectedPet?.species)
  const petSize = selectedPet ? serviceSize(selectedPet.weightKg, manualSize) : null
  const availableServices = (serviceOptions ?? []).flatMap(option => {
    const price = option.prices.find(entry => entry.species === petSpecies && entry.size === petSize)
    return price ? [{ id: option.id, name: option.name, price: price.unitPrice }] : []
  })
  const selectedServiceKeys = availableServices.filter(option => services[option.id]).map(option => option.id)
  const isFormValid = canOperate && !!selectedPet && (!chosenBayId || freeBays.some(b=>b.id===chosenBayId)) && selectedServiceKeys.length > 0 && selectedServiceKeys.length <= 50 && !serviceOptionsError
  const serviceTotal = availableServices.filter(option=>services[option.id]).reduce((total,option)=>total+Number(option.price),0)
  useEffect(()=>{intakeBody.current?.scrollTo({top:0})},[intakeStep])

  useEffect(() => {
    if (!newVisit) return
    let active = true
    setServiceOptions(null)
    setServiceOptionsError('')
    void api<ServiceOption[]>('GET', '/bath/service-options').then(result => {
      if (!active) return
      if (!Array.isArray(result)) throw new Error('Resposta inválida da API de serviços.')
      setServiceOptions(result)
    }).catch(error => {
      if (active) setServiceOptionsError(msg(error))
    })
    return () => { active = false }
  }, [newVisit, serviceOptionsRevision])

  const refresh = useCallback(async () => {
    setLoading(true)
    try { setBoard(await api<Board>('GET',`/bath/board?terminalCode=${encodeURIComponent(terminalCode)}`)); setError('') }
    catch (e) { setError(msg(e)) }
    finally { setLoading(false) }
  }, [terminalCode])
  useEffect(() => { void refresh() }, [refresh])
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


  function openTransfer() {
    if (!selected || busy || !canOperate) return
    setTransfer({ visitId: selected.id, fromBayId: selected.bayId, petName: selected.pet.name })
    setTransferDestination('')
    setTransferError('')
    setNotice('')
  }

  async function confirmTransfer() {
    if (!transfer || !transferIsCurrent || !transferTargetValid || busy || !canOperate) return
    const target = transferDestination === 'none' ? null : transferDestination
    const destinationLabel = bayLabel(board.bays.find(b => b.id === target))
    setBusy(true); setTransferError(''); setError(''); setNotice('')
    try {
      await api('POST', `/bath/visits/${transfer.visitId}/transfer-bay`, {
        terminalCode, fromBayId: transfer.fromBayId, toBayId: target,
      })
      // Atualização local imediata; a consulta seguinte reconcilia com o servidor.
      setBoard(old => ({
        ...old,
        visits: old.visits.map(v => v.id === transfer.visitId ? { ...v, bayId: target } : v),
        occupiedBayIds: [...new Set([
          ...(old.occupiedBayIds ?? []).filter(id => id !== transfer.fromBayId),
          ...(target ? [target] : []),
        ])],
      }))
      setTransfer(null)
      setSelectedId(transfer.visitId)
      setNotice(target ? `${transfer.petName} transferido para ${destinationLabel}.` : `Baia de ${transfer.petName} liberada. O atendimento continua ativo.`)
      await refresh()
    } catch (e) {
      await refresh()
      setTransferError(msg(e))
      setTransferDestination('')
    } finally { setBusy(false) }
  }

  function openNewVisit(bayId = '') {
    if (!canOperate || busy) return
    setSelectedPet(null);setIntakeStep(1);setIntakeSaving(false);setChosenBayId(bayId);setManualSize('SMALL')
    setServices(defaultServices);setFulfillmentMode('PICKUP');setNotes('');setError('');setShowReport(false);setNewVisit(true)
  }
  function closeNewVisit() {
    if (busy || intakeSaving) return
    setNewVisit(false);setError('')
  }
  function chooseIntakePet(pet: IntakePet | null) {
    if (pet?.id !== selectedPet?.id) {setServices(defaultServices);setManualSize('SMALL')}
    setSelectedPet(pet)
  }
  async function createVisit() {
    if (!isFormValid || !selectedPet || busy) return
    const payload = { terminalCode, fulfillmentMode, petId: selectedPet.id, bayId: chosenBayId || null, serviceKeys: selectedServiceKeys, notes, ...(selectedPet.weightKg==null?{size:manualSize}:{}) }
    let createdId: string | null = null
    if (await action(async () => {
      const result = await api<{ id: string }>('POST','/bath/visits',payload)
      createdId = result.id
    },'Atendimento registrado e iniciado.')) {
      setNewVisit(false);setSelectedPet(null);setSelectedId(createdId)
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
  const selectedProduct = products.find(p => p.id === productId)
  const suggested = selectedPet?.weightKg == null ? 20 : Number(selectedPet.weightKg) <= 10 ? 10 : Number(selectedPet.weightKg) <= 25 ? 20 : Number(selectedPet.weightKg) <= 40 ? 35 : 55

  return <div className="bath-central">
    <PosConfirmDialog open={!!visitConfirmation} intent={visitConfirmation?.status === 'CANCELLED' ? 'warning' : 'success'} title={visitConfirmation?.status === 'CANCELLED' ? 'Cancelar atendimento?' : 'Confirmar retirada do pet?'} summary={selected?.pet.name} description={visitConfirmation?.status === 'CANCELLED' ? 'O atendimento será cancelado. Confira o histórico do consumo antes de continuar.' : 'Confirma que o pet foi entregue ao tutor? A baia será liberada.'} warning={visitConfirmation?.status === 'CANCELLED' ? 'Produtos já consumidos não são devolvidos automaticamente ao estoque.' : undefined} confirmText={visitConfirmation?.status === 'CANCELLED' ? 'Confirmar cancelamento' : 'Confirmar retirada'} onCancel={()=>setVisitConfirmation(null)} onConfirm={()=>{ const task=visitConfirmation;setVisitConfirmation(null);if(task)void updateVisit(task.status, task.bayId, true) }} />
    <div className="bath-heading"><div><span className="bath-kicker">ATENDIMENTO PET • GESTÃO DE BAIAS</span><h2>Central de Banho e Tosa</h2><p>Organize os pets, acompanhe os serviços e registre o consumo de insumos.</p></div><div className="bath-actions"><button className="bath-btn bath-outline" disabled={loading} onClick={()=>void refresh()}><RefreshCw size={16}/> Atualizar</button><button className="bath-btn bath-outline" onClick={()=>{setShowReport(v=>!v);setSelectedId(null)}}><Droplets size={16}/> Consumo mensal</button><button className="bath-btn bath-outline bath-settings-trigger" type="button" title="Configurar quantidade de baias" aria-label="Configurações de Banho e Tosa" onClick={openBaySettings}><Settings2 size={17}/> Configurações</button><button className="bath-btn bath-green" disabled={!canOperate} onClick={()=>openNewVisit()}><Plus size={17}/> Novo atendimento</button></div></div>
    {error && <div className="bath-alert bath-error">{error}<button title="Fechar" onClick={()=>setError('')}><X size={16}/></button></div>}
    {notice && <div className="bath-alert bath-notice">{notice}<button title="Fechar" onClick={()=>setNotice('')}><X size={16}/></button></div>}
    
    <div className="bath-stats"><div><span>Total de baias</span><strong>{board.bays.length}</strong></div><div><span>Baias ocupadas</span><strong>{board.bays.length-freeBays.length}</strong></div><div><span>Em atendimento</span><strong>{board.visits.filter(v=>v.status==='IN_PROGRESS').length}</strong></div><div><span>Prontos para retirada</span><strong>{board.visits.filter(v=>v.status==='READY').length}</strong></div></div>
    {showReport ? <section className="bath-panel bath-report"><h3>Relatório de consumo por produto</h3><div className="bath-strip"><label>Mês <input type="month" value={reportMonth} onChange={e=>setReportMonth(e.target.value)}/></label><button className="bath-btn bath-green" onClick={()=>void loadReport()}>Consultar</button></div>{report ? <><p>{report.visits} atendimentos registrados no período.</p><div className="bath-report-table"><div className="bath-report-header"><b>Insumo</b><b>Consumo</b><b>Custo estimado</b></div>{report.products.map(p=><div key={p.productId}><span>{p.name}</span><strong>{p.quantityMl.toLocaleString('pt-BR')} mL</strong><strong>{p.cost.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div>)}{report.products.length===0&&<p>Nenhum consumo registrado neste mês.</p>}</div></> : <p>Escolha um mês e clique em Consultar.</p>}</section> : <div className="bath-layout"><section className="bath-bays"><div className="bath-sectiontitle"><h3>Baias</h3><span>{freeBays.length} disponíveis</span></div><div className="bath-grid">{board.bays.map(b=>{const v=board.visits.find(v=>v.bayId===b.id);const unavailable=!v&&occupiedBays.has(b.id);return <button type="button" key={b.id} disabled={unavailable||busy||(!v&&!canOperate)} onClick={()=>{setSelectedId(v?.id||null);if(!v){openNewVisit(b.id)}}} className={'bath-bay '+(v?`bath-${v.status.toLowerCase()}`:unavailable?'bath-waiting':'bath-free')+(v&&selectedId===v.id?' bath-selected':'')}><span className="bath-baytop">BAIA {String(b.number).padStart(2,'0')} {v||unavailable?<PawPrint size={19}/>:<CheckCircle2 size={19}/>}</span><span className="stitch-bay-identity"><span className="stitch-bay-avatar">{v ? (v.pet.species.toUpperCase()==='CAT'?<Cat size={26}/>:<Dog size={26}/>) : <PawPrint size={24}/>}</span><strong>{v?.pet.name || (unavailable?'Ocupada':'Disponível')}</strong></span><small>{v ? `${porte(v.pet.weightKg)} · ${visitServiceSummary(v)}` : unavailable?'Outro atendimento em andamento':'Pronta para receber'}</small><span className="bath-state">{v?labels[v.status]:unavailable?'Ocupada':'Livre'}</span></button>})}{board.bays.length===0&&<div className="bath-empty">Nenhuma baia configurada. Clique na <b>engrenagem Configurações</b>, informe a quantidade e salve.</div>}</div><div className="bath-sectiontitle" style={{marginTop:24}}><h3>Atendimentos sem baia</h3></div><div className="bath-list">{board.visits.filter(v=>!v.bayId).map(v=><button key={v.id} className="bath-listrow" onClick={()=>setSelectedId(v.id)}><PawPrint size={17}/><strong>{v.pet.name}</strong><span>{labels[v.status]}</span></button>)}{!board.visits.some(v=>!v.bayId)&&<small>Nenhum atendimento aguardando baia.</small>}</div></section>
    <section className="bath-panel bath-detail">{selected ? <><div className="bath-detailtop"><div><span>ATENDIMENTO SELECIONADO</span><h3>{selected.pet.name}</h3><p>Tutor: {selected.pet.customer.name} · {selected.pet.breed||selected.pet.species}</p></div><button className="bath-icon" onClick={()=>setSelectedId(null)} aria-label="Fechar"><X size={18}/></button></div><div className="bath-badges"><span>{labels[selected.status]}</span><span>{porte(selected.pet.weightKg)}{selected.pet.weightKg ? ` · ${selected.pet.weightKg} kg` : ''}</span></div>
      <div className="bath-fulfillment-panel bath-current-bay">
        <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
          <div><small>Baia atual</small><strong style={{ display: 'block', marginTop: 4 }}>{bayLabel(board.bays.find(b => b.id === selected.bayId))}</strong></div>
          <button type="button" className="bath-btn bath-blue" disabled={busy||!canOperate||(!selected.bayId&&!freeBays.length)} onClick={openTransfer}>
            <ArrowLeftRight size={17}/> {selected.bayId?'Transferir baia':'Atribuir baia'}
          </button>
        </div>
      </div>
      {(selected.pet.allergies||selected.pet.careNotes)&&<div className="bath-care"><strong>⚠ Cuidados e alergias</strong><p>{selected.pet.allergies} {selected.pet.careNotes}</p></div>}<h4>Serviços solicitados</h4><div className="bath-chips">{visitServiceNames(selected).map((name, index)=><span key={index + ':' + name}><CheckCircle2 size={13}/>{name}</span>)}</div>{selected.notes&&<p className="bath-observation">{selected.notes}</p>}
      <div className="bath-payment-summary"><h4>Resumo dos serviços</h4>{!selected.lines?.length && <button type="button" className="bath-btn bath-green" disabled={busy} onClick={()=>void priceExisting()}>Definir preços deste atendimento anterior</button>}{(selected.lines||[]).map(line=><div key={line.id}><span>{line.name}</span><strong>{Number(line.unitPrice).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div>)}<div className="bath-payment-total"><b>Total de serviços</b><strong>{(selected.lines||[]).reduce((n,l)=>n+Number(l.unitPrice),0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div><p>{selected.sale?`Pago na venda #${selected.sale.number}. Pode entregar o pet.`:selected.status==='READY'?'Pronto: para retirada, inclua no caixa; para entrega externa, abra Entregas e Recebimentos.':'O pagamento será feito na Frente de Caixa depois de pronto.'}</p><small>Shampoo e insumos utilizados são custo interno e não são cobrados separadamente.</small></div>
      <h4>Retirada ou entrega</h4>
      <div className="bath-fulfillment-panel"><div className="bath-mode-buttons"><button type="button" className={'bath-btn '+(selected.fulfillmentMode==='PICKUP'?'bath-green':'bath-outline')} disabled={busy||!canOperate||!!selected.sale} onClick={()=>void updateFulfillment('PICKUP')}>Retirada no balcão</button><button type="button" className={'bath-btn '+(selected.fulfillmentMode==='DELIVERY'?'bath-green':'bath-outline')} disabled={busy||!canOperate||!!selected.sale} onClick={()=>void updateFulfillment('DELIVERY')}>Entrega externa</button></div><small>{selected.fulfillmentMode==='DELIVERY'?'Ao ficar pronto, este pet aparecerá na lista Prontos para entrega.':'O tutor buscará o pet no estabelecimento.'}</small>{selected.fulfillmentMode==='DELIVERY'&&selected.status==='READY'&&<button type="button" className="bath-btn bath-blue" onClick={onGoDeliveries}><Plus size={15}/> Abrir preparação da entrega</button>}</div>
      <h4>Andamento</h4><div className="bath-steps">{selected.status==='WAITING'&&<button className="bath-btn bath-blue" disabled={busy} onClick={()=>void updateVisit('IN_PROGRESS')}><Clock3 size={16}/> Iniciar atendimento</button>}{selected.status==='IN_PROGRESS'&&<button className="bath-btn bath-green" disabled={busy} onClick={()=>void updateVisit('READY')}><CheckCircle2 size={16}/> Marcar como pronto</button>}{selected.status==='READY'&&<><button className="bath-btn bath-green" disabled={busy||!selected.sale} onClick={()=>void updateVisit('DELIVERED')}><CheckCircle2 size={16}/> {selected.sale?'Entregar pet':'Aguardando pagamento'}</button><button className="bath-btn bath-outline" disabled={busy} onClick={()=>void updateVisit('IN_PROGRESS')}>Retomar</button></>}{(selected.status==='WAITING'||selected.status==='IN_PROGRESS')&&<button className="bath-btn bath-outline" disabled={busy||!canOperate} onClick={()=>void updateVisit('CANCELLED')}>Cancelar atendimento</button>}</div>
      <h4>Consumo de produtos (mL)</h4><p className="bath-hint">Informe a quantidade utilizada de cada produto. A confirmação desconta o estoque; produtos em litros são convertidos automaticamente.</p><div className="bath-form"><input value={productSearch} onChange={e=>{setProductSearch(e.target.value);setProductId('');setConsumptionKey(null)}} placeholder="Filtrar shampoo ou condicionador..."/><select value={productId} onChange={e=>{setProductId(e.target.value);setConsumptionKey(null)}}><option value="">Selecione um produto</option>{products.map(p=><option value={p.id} key={p.id}>{p.name} · {p.currentStock} {p.unit}</option>)}</select><label>Quantidade utilizada (mL)<input type="number" min="1" max="100000" step="1" value={quantityMl} onChange={e=>{setQuantityMl(e.target.value);setConsumptionKey(null)}} /></label>{selectedProduct&&<small>Disponível: {selectedProduct.currentStock} {selectedProduct.unit}. Registre o consumo real ou estimado.</small>}<button className="bath-btn bath-green" disabled={busy||!productId||selected.status==='WAITING'} onClick={()=>void addConsumption()}><Droplets size={16}/> Confirmar baixa do estoque</button></div><div className="bath-used">{selected.consumptions.map(c=><div key={c.id}><span>{c.product.name}</span><strong>{c.quantityMl} mL</strong></div>)}{selected.consumptions.length===0&&<small>Nenhum insumo consumido neste atendimento.</small>}</div>
    </> : <div className="bath-placeholder"><Scissors size={44}/><h3>Selecione uma baia ocupada</h3><p>Veja o pet, os serviços solicitados e acompanhe cada etapa do banho.</p><Sparkles size={21}/></div>}</section></div>}
    {transfer && <div className="bath-overlay" onKeyDown={e=>{if(e.key==='Escape'&&!busy)setTransfer(null)}}>
      <section className="bath-modal bath-settings-modal" role="dialog" aria-modal="true" aria-labelledby="bath-transfer-title">
        <div className="bath-modalhead"><div><span>{transfer.petName}</span><h3 id="bath-transfer-title"><ArrowLeftRight size={22}/> {transfer.fromBayId?'Transferir baia':'Atribuir baia'}</h3></div><button type="button" className="bath-icon" aria-label="Fechar transferência" disabled={busy} onClick={()=>setTransfer(null)}><X size={18}/></button></div>
        <div className="bath-settings-preview"><PawPrint size={20}/><div><small>Origem</small><strong>{bayLabel(board.bays.find(b => b.id === transfer.fromBayId))}</strong></div></div>
        <label htmlFor="bath-transfer-destination">Baia de destino
          <select id="bath-transfer-destination" autoFocus value={transferDestination} disabled={busy||!transferIsCurrent} onChange={e=>{setTransferDestination(e.target.value);setTransferError('')}}>
            <option value="">Selecione uma baia disponível</option>
            {transferTargets.map(b=><option key={b.id} value={b.id}>{bayLabel(b)} — Livre</option>)}
            {transfer.fromBayId && <option value="none">Sem baia — liberar a atual</option>}
          </select>
        </label>
        {!transferTargets.length && <p className="bath-settings-warning">Nenhuma outra baia está disponível no momento.</p>}
        {!transferIsCurrent && <p className="bath-settings-error" role="alert">O atendimento foi alterado. Feche esta janela e selecione o pet novamente.</p>}
        {transferError && <p className="bath-settings-error" role="alert">{transferError}</p>}
        <p className="bath-hint">Os serviços, valores, consumo e andamento permanecem iguais.</p>
        <div className="bath-modalactions">
          <button type="button" className="bath-btn bath-outline" disabled={busy} onClick={()=>setTransfer(null)}>Cancelar</button>
          <button type="button" className="bath-btn bath-green" disabled={busy||!canOperate||!transferIsCurrent||!transferTargetValid} onClick={()=>void confirmTransfer()}><CheckCircle2 size={17}/> {busy?'Salvando...':transferDestination==='none'?'Liberar baia':transfer.fromBayId?'Confirmar transferência':'Confirmar atribuição'}</button>
        </div>
      </section>
    </div>}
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
    {newVisit && <div className="bath-overlay" onKeyDown={e=>{if(e.key==='Escape')closeNewVisit()}}>
      <section className="bath-modal bath-intake-modal" role="dialog" aria-modal="true" aria-labelledby="bath-intake-title">
        <div className="bath-intake-header">
          <div className="bath-modalhead"><div><span>NOVO ATENDIMENTO</span><h3 id="bath-intake-title">Receber um pet</h3></div><button type="button" className="bath-icon" aria-label="Fechar novo atendimento" disabled={busy||intakeSaving} onClick={closeNewVisit}><X size={20}/></button></div>
          <div className="bath-intake-steps"><span className={intakeStep===1?'is-active':'is-done'}>{intakeStep===2?<CheckCircle2 size={16}/>:<b>1</b>} Tutor e pet</span><span className={intakeStep===2?'is-active':''}><b>2</b> Serviços e baia</span></div>
        </div>
        <div className="bath-intake-body" ref={intakeBody}>
          <div hidden={intakeStep!==1}>
            <BathIntakePicker terminalCode={terminalCode} canCreateCustomer={canCreateCustomer} canCreatePet={canCreatePet} onSelect={chooseIntakePet} onContinue={()=>{if(selectedPet)setIntakeStep(2)}} onCancel={closeNewVisit} onBusyChange={setIntakeSaving}/>
          </div>
          {intakeStep===2 && selectedPet && <div className="bath-intake-details">
            <div className="bath-intake-selected"><div className="bath-intake-avatar"><PawPrint size={22}/></div><div><strong>{selectedPet.name}</strong><small>Tutor: {selectedPet.customer.name}</small><small>{porte(selectedPet.weightKg)}{selectedPet.weightKg? ` · ${selectedPet.weightKg} kg`:''}{selectedPet.breed? ` · ${selectedPet.breed}`:''}</small></div><button type="button" className="bath-btn bath-outline" disabled={busy} onClick={()=>setIntakeStep(1)}>Trocar pet</button></div>
            {(selectedPet.allergies||selectedPet.careNotes)&&<div className="bath-care"><strong>Cuidados e alergias</strong>{selectedPet.allergies&&<p>Alergias: {selectedPet.allergies}</p>}{selectedPet.careNotes&&<p>{selectedPet.careNotes}</p>}</div>}
            <div className="bath-intake-fields">
              {selectedPet.weightKg == null && <label>Porte para cálculo do preço<select value={manualSize} disabled={busy} onChange={e=>{setManualSize(e.target.value);setServices(defaultServices)}}><option value="SMALL">Pequeno</option><option value="MEDIUM">Médio</option><option value="LARGE">Grande</option><option value="GIANT">Gigante</option></select></label>}
              <label>Baia<select value={chosenBayId} disabled={busy} onChange={e=>setChosenBayId(e.target.value)}><option value="">Sem baia por enquanto</option>{chosenBayId&&!freeBays.some(b=>b.id===chosenBayId)&&<option value={chosenBayId}>Baia indisponível — escolha outra</option>}{freeBays.map(b=><option key={b.id} value={b.id}>{bayLabel(b)}</option>)}</select></label>
            </div>
            <div><h4>Como o tutor receberá o pet?</h4><div className="bath-mode-buttons bath-mode-create"><button type="button" className={'bath-btn '+(fulfillmentMode==='PICKUP'?'bath-green':'bath-outline')} disabled={busy} onClick={()=>setFulfillmentMode('PICKUP')}>Retirada no balcão</button><button type="button" className={'bath-btn '+(fulfillmentMode==='DELIVERY'?'bath-green':'bath-outline')} disabled={busy} onClick={()=>setFulfillmentMode('DELIVERY')}>Entrega externa</button></div></div>
            <div><h4>Serviços solicitados</h4>
              <div className="bath-checks bath-intake-services">
                {serviceOptionsError ? <div role="alert" className="bath-settings-error" style={{gridColumn:'1 / -1'}}><p>{serviceOptionsError}</p><button type="button" className="bath-btn bath-outline" disabled={busy} onClick={()=>setServiceOptionsRevision(value=>value+1)}><RefreshCw size={15}/> Tentar novamente</button></div>
                :serviceOptions===null?<p className="bath-hint" style={{gridColumn:'1 / -1'}}>Carregando serviços...</p>
                :!petSpecies?<p className="bath-hint" style={{gridColumn:'1 / -1'}}>Espécie não reconhecida. Confira o cadastro do pet.</p>
                :!availableServices.length?<p className="bath-hint" style={{gridColumn:'1 / -1'}}>Nenhum serviço tem preço para esta espécie e porte. Configure em Atendimentos → Banho e tosa.</p>
                :availableServices.map(option=><label key={option.id} className={services[option.id]?'is-selected':''}><input type="checkbox" checked={!!services[option.id]} disabled={busy} onChange={e=>setServices(old=>({...old,[option.id]:e.target.checked}))}/><span className="bath-intake-servicecopy"><strong>{option.name}</strong><small>{Number(option.price).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</small></span></label>)}
              </div>
              {selectedServiceKeys.length>50&&<p className="bath-settings-error">Selecione no máximo 50 serviços.</p>}
            </div>
            <label>Observações<textarea rows={3} disabled={busy} maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Preferências, cuidados, orientações..."/></label>
            <p className="bath-hint">Referência de shampoo para este porte: cerca de {suggested} mL. Não há baixa automática ao abrir o atendimento.</p>
            {error&&<p className="bath-settings-error" role="alert">{error}</p>}
          </div>}
        </div>
        {intakeStep===2&&<div className="bath-intake-footer">
          <div><small>Total de serviços · {selectedServiceKeys.length} selecionado(s)</small><strong>{serviceTotal.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></div>
          <div className="bath-modalactions"><button type="button" className="bath-btn bath-outline" disabled={busy} onClick={()=>setIntakeStep(1)}>Voltar</button><button type="button" className="bath-btn bath-green" disabled={busy||!isFormValid} onClick={()=>void createVisit()}><Plus size={17}/> {busy?'Registrando...':'Registrar e iniciar'}</button></div>
        </div>}
      </section>
    </div>}
  </div>
}
