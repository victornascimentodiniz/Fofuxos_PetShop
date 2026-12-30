import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ShieldAlert, Wallet, ShoppingBag, Truck, PawPrint, Banknote, CreditCard, QrCode, ArrowDownToLine, ArrowUpFromLine, Lock, Unlock, RefreshCw, ChevronDown, ChevronUp, History, CalendarClock, CheckCircle2 } from 'lucide-react'
import { api, money } from './api'
import type { Cash, CashReport, PageData } from './api'

type SessionSummary = {
  id: string; terminalCode: string; status: 'OPEN'|'CLOSED'; openedAt: string; closedAt: string|null;
  openedBy: { name:string }; closedBy: { name:string }|null;
  openingAmount: string; closingDeclaredAmount: string|null;
}
type Props = {
  cash: Cash|null; terminalCode: string; ownsCash:boolean; busy:boolean; pending:boolean; cartCount:number;
  can: (permission:string)=>boolean;
  onAction: (action:'open'|'close'|'supply'|'withdrawal')=>void;
  onRefreshCash:()=>Promise<unknown>;
  onError:(message:string)=>void;
}
const date = (value:string|null|undefined) => value ? new Date(value).toLocaleString('pt-BR') : '—'
const methodName = (value:string) => ({CASH:'Dinheiro',PIX:'Pix',DEBIT_CARD:'Débito',CREDIT_CARD:'Crédito',OTHER:'Outros'} as Record<string,string>)[value]||value
const movementName = (value:string) => ({OPENING:'Abertura',SUPPLY:'Suprimento',WITHDRAWAL:'Sangria',CASH_SALE:'Venda em dinheiro',CASH_REFUND:'Devolução em dinheiro'} as Record<string,string>)[value]||value
const channelName = (value:string) => ({COUNTER:'Venda no balcão',BATH_COUNTER:'Banho / retirada',DELIVERY:'Entrega externa'} as Record<string,string>)[value]||value
const channelIcon = (value:string) => value==='DELIVERY'?<Truck size={16}/>:value==='BATH_COUNTER'?<PawPrint size={16}/>:<ShoppingBag size={16}/>
const detailsError = (e:unknown) => e instanceof Error ? e.message : 'Não foi possível carregar o controle de caixa.'

export default function CashControl({cash,terminalCode,ownsCash,busy,pending,cartCount,can,onAction,onRefreshCash,onError}:Props) {
  const [report,setReport] = useState<CashReport|null>(null)
  const [sessions,setSessions] = useState<SessionSummary[]>([])
  const [selectedId,setSelectedId] = useState<string|null>(null)
  const [tab,setTab] = useState<'sales'|'movements'|'closed'>('sales')
  const [page,setPage] = useState(1)
  const [expanded,setExpanded] = useState<string|null>(null)
  const [loading,setLoading] = useState(false)
  const [cancelTarget,setCancelTarget] = useState<{ id:string; number:number; external:boolean }|null>(null)
  const [authorizerUsername,setAuthorizerUsername] = useState('')
  const [authorizerPassword,setAuthorizerPassword] = useState('')
  const [cancelReason,setCancelReason] = useState('')
  const [refundReference,setRefundReference] = useState('')
  const [externalRefundConfirmed,setExternalRefundConfirmed] = useState(false)
  const [cancelling,setCancelling] = useState(false)
  const [counter,setCounter] = useState(0)
  const canHistory = can('pos.close')
  const currentSelected = !selectedId
  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const result = selectedId
        ? await api<CashReport>('GET',`/pos/cash/closed-report/${selectedId}?terminalCode=${encodeURIComponent(terminalCode)}&page=${page}`)
        : await api<CashReport|null>('GET',`/pos/cash/current-report?terminalCode=${encodeURIComponent(terminalCode)}&page=${page}`)
      setReport(result)
      if (canHistory) {
        const h = await api<PageData<SessionSummary>>('GET',`/pos/cash/history?terminalCode=${encodeURIComponent(terminalCode)}&page=1&limit=50`)
        setSessions(h.data)
      }
    } catch(e) { onError(detailsError(e)) }
    finally { setLoading(false) }
  },[selectedId,terminalCode,page,canHistory,onError])
  useEffect(()=>{void fetchData()},[fetchData,counter,cash?.id,cash?.summary?.expectedCash])
  function chooseSession(id:string|null) {setSelectedId(id);setPage(1);setExpanded(null);setTab(id?'sales':'sales')}
  function refresh() {void onRefreshCash().catch(e=>onError(detailsError(e)));setCounter(n=>n+1)}
  const payments = report?.paymentsByMethod ?? []
  const getPayment = (method:string)=>payments.find(p=>p.method===method)?.amount??'0'
  const selectedSale = report?.sales.find(s => s.id === expanded) ?? report?.sales[0] ?? null
  async function confirmCancel(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!cancelTarget || cancelling)return
    setCancelling(true)
    try{
      await api('POST',`/pos/sales/${cancelTarget.id}/cancel`,{
        authorizerUsername:authorizerUsername.trim(), authorizerPassword,
        reason:cancelReason.trim(), externalRefundConfirmed,
        refundReference:refundReference.trim() || undefined
      })
      setCancelTarget(null);setAuthorizerPassword('');setAuthorizerUsername('');setCancelReason('');setRefundReference('')
      setExternalRefundConfirmed(false)
      await onRefreshCash()
      setCounter(n=>n+1)
    }catch(e){onError(detailsError(e))}
    finally{setCancelling(false)}
  }
  function startCancel(s:NonNullable<typeof selectedSale>){
    setAuthorizerUsername('');setAuthorizerPassword('');setCancelReason('')
    setRefundReference('');setExternalRefundConfirmed(false)
    setCancelTarget({id:s.id,number:s.number,external:s.payments.some(p=>p.method!=='CASH')})
  }
  const activeSession = !!cash && currentSelected
  return <div className="cash-hub">
    <div className="cash-hub-heading">
      <div><span className="cash-hub-eyebrow">GESTÃO DO TERMINAL · {terminalCode}</span><h2>Controle de caixa</h2><p>Vendas, recebimentos e movimentações reunidos em um único lugar.</p></div>
      <button className="secondary" onClick={refresh} disabled={loading}><RefreshCw size={16} className={loading?'spin':''}/> Atualizar</button>
    </div>
    {selectedId&&<button className="cash-hub-back" onClick={()=>chooseSession(null)}>← Voltar ao caixa atual</button>}
    <div className="cash-hub-status">
      <div className="cash-hub-status-title"><span className={`cash-hub-dot ${activeSession?'open':''}`}/><strong>{report?`Caixa ${report.session.status==='OPEN'?'aberto':'fechado'}`:cash?'Caixa aberto':'Caixa fechado'}</strong><span>Início: {date(report?.session.openedAt)}</span></div>
      {report&&<span className="cash-hub-operator">Responsável: {report.session.openedBy?.name||'—'}</span>}
    </div>
    {report ? <>
      <div className="cash-hub-kpis">
        <div className="cash-hub-kpi violet"><span><ShoppingBag size={17}/> Vendas do turno</span><strong>{money(report.totalSalesAmount)}</strong><small>{report.salesCount} venda(s) registrada(s)</small></div>
        <div className="cash-hub-kpi green"><span><Banknote size={17}/> Em dinheiro</span><strong>{money(getPayment('CASH'))}</strong><small>Recebido em dinheiro</small></div>
        <div className="cash-hub-kpi blue"><span><QrCode size={17}/> Pix</span><strong>{money(getPayment('PIX'))}</strong><small>Pagamentos informados</small></div>
        <div className="cash-hub-kpi amber"><span><Wallet size={17}/> Dinheiro esperado</span><strong>{money(report.summary.expectedCash)}</strong><small>Saldo físico calculado</small></div>
      </div>
      <div className="cash-hub-payments"><div><CreditCard size={17}/> Cartão débito: <b>{money(getPayment('DEBIT_CARD'))}</b></div><div><CreditCard size={17}/> Cartão crédito: <b>{money(getPayment('CREDIT_CARD'))}</b></div><div><Banknote size={17}/> Abertura: <b>{money(report.summary.openingAmount)}</b></div><div><ArrowDownToLine size={17}/> Suprimentos: <b>{money(report.summary.supplyAmount)}</b></div><div><ArrowUpFromLine size={17}/> Sangrias: <b>{money(report.summary.withdrawalAmount)}</b></div></div>
    </> : <div className="cash-hub-empty"><Lock size={25}/><b>Nenhum caixa aberto neste terminal.</b><span>Abra o caixa para acompanhar vendas e movimentações. O histórico de caixas fechados continua disponível.</span></div>}
    {currentSelected&&<div className="cash-hub-actions">
      {!cash ? <button className="primary" disabled={!can('pos.open')||busy} onClick={()=>onAction('open')}><Unlock size={17}/> Abrir caixa</button>:<>
        <button className="cash-hub-supply" disabled={!ownsCash||!can('pos.supply')||busy} onClick={()=>onAction('supply')}><ArrowDownToLine size={17}/> Suprimento</button>
        <button className="cash-hub-withdraw" disabled={!ownsCash||!can('pos.withdrawal')||busy} onClick={()=>onAction('withdrawal')}><ArrowUpFromLine size={17}/> Sangria</button>
        <button className="cash-hub-close" disabled={!ownsCash||!can('pos.close')||busy||pending||cartCount>0} onClick={()=>onAction('close')}><Lock size={17}/> Fechar caixa</button>
      </>}
    </div>}
    <div className="cash-hub-tabs">
      <button className={tab==='sales'?'active':''} onClick={()=>setTab('sales')}><ShoppingBag size={16}/> Vendas</button>
      <button className={tab==='movements'?'active':''} onClick={()=>setTab('movements')}><History size={16}/> Movimentações</button>
      {canHistory&&<button className={tab==='closed'?'active':''} onClick={()=>setTab('closed')}><CalendarClock size={16}/> Histórico de caixas</button>}
    </div>
    {tab==='sales'&&<div className="stitch-sales-detail-layout"><section className="cash-hub-list">
      <div className="cash-hub-list-heading"><h3>Vendas deste caixa</h3><span>{report?.salesCount||0} venda(s) no turno</span></div>
      {report?.sales.length ? report.sales.map(s=><div className="cash-hub-row" key={s.id}>
        <button className="cash-hub-row-button" onClick={()=>setExpanded(expanded===s.id?null:s.id)} aria-expanded={expanded===s.id}>
          <span className="cash-hub-row-icon">{channelIcon(s.channel)}</span>
          <span className="cash-hub-row-text"><strong>Venda #{s.number} {s.status==='CANCELLED'?'· CANCELADA':''}</strong><small>{channelName(s.channel)} · {date(s.createdAt)}</small></span>
          <strong className="cash-hub-row-value">{money(s.totalAmount)}</strong>{expanded===s.id?<ChevronUp size={17}/>:<ChevronDown size={17}/>}
        </button>
        {expanded===s.id&&<div className="cash-hub-details"><div><b>Operador:</b> {s.operator.name}</div>{s.bathVisit&&<div><b>Pet:</b> {s.bathVisit.pet.name} · <b>Tutor:</b> {s.bathVisit.pet.customer.name}</div>}{s.bathVisit?.deliveryOrder&&<div><b>Entregador:</b> {s.bathVisit.deliveryOrder.driverName} · <b>Situação:</b> {s.bathVisit.deliveryOrder.status}</div>}
        <h4>Itens da venda</h4>{s.items.map(i=><div className="cash-hub-detail-item" key={i.id}><span>{i.productName}<small>{Number(i.quantity).toLocaleString('pt-BR')} {i.unit} × {money(i.unitPrice)}</small></span><b>{money(i.totalAmount)}</b></div>)}
        <div className="cash-hub-detail-item"><span>Desconto</span><b>− {money(s.discountAmount)}</b></div>
        <h4>Pagamentos</h4>{s.payments.map((p,i)=><div key={i} className="cash-hub-detail-item"><span>{methodName(p.method)}{p.receivedAmount&&p.method==='CASH'?` · Recebido ${money(p.receivedAmount)} · Troco ${money(p.changeAmount)}`:''}</span><b>{money(p.amount)}</b></div>)}
        {s.notes&&<p>Observações: {s.notes}</p>}
        </div>}
      </div>):<p className="cash-hub-none">Nenhuma venda registrada neste caixa.</p>}
      {report && report.pagination.totalPages>1&&<div className="cash-hub-pages"><button disabled={page<=1||loading} onClick={()=>{setPage(p=>p-1);setExpanded(null)}}>Anterior</button><span>Página {page} de {report.pagination.totalPages}</span><button disabled={page>=report.pagination.totalPages||loading} onClick={()=>{setPage(p=>p+1);setExpanded(null)}}>Próxima</button></div>}
    </section>
    <aside className="stitch-cash-inspector" aria-label="Detalhes da venda selecionada">
      {selectedSale ? <>
        <div className="stitch-cash-inspector-top"><span>DETALHAMENTO DA VENDA</span><strong>{channelName(selectedSale.channel)}</strong></div>
        <h3>Venda #{selectedSale.number} {selectedSale.status==='CANCELLED'?'· Cancelada':''}</h3>
        <p>{date(selectedSale.createdAt)} · {selectedSale.operator.name}</p>
        {selectedSale.bathVisit&&<div className="stitch-cash-inspector-pet"><PawPrint size={16}/> {selectedSale.bathVisit.pet.name} · Tutor: {selectedSale.bathVisit.pet.customer.name}</div>}
        <h4>Produtos e serviços</h4>
        <div className="stitch-cash-inspector-items">{selectedSale.items.map(i=><div key={i.id}><span>{Number(i.quantity).toLocaleString('pt-BR')}× {i.productName}</span><b>{money(i.totalAmount)}</b></div>)}</div>
        <div className="stitch-cash-inspector-line"><span>Subtotal</span><b>{money(selectedSale.subtotal)}</b></div>
        <div className="stitch-cash-inspector-line"><span>Desconto</span><b>− {money(selectedSale.discountAmount)}</b></div>
        <div className="stitch-cash-inspector-line highlight"><span>Total pago</span><strong>{money(selectedSale.totalAmount)}</strong></div>
        <h4>Pagamento</h4>
        {selectedSale.payments.map((pay,i)=><div className="stitch-cash-inspector-line" key={i}><span>{methodName(pay.method)}</span><b>{money(pay.amount)}</b></div>)}
        {selectedSale.bathVisit?.deliveryOrder&&<div className="stitch-cash-delivery"><Truck size={16}/><div><b>Entrega externa</b><span>Entregador: {selectedSale.bathVisit.deliveryOrder.driverName}</span><span>Status: {selectedSale.bathVisit.deliveryOrder.status}</span></div></div>}
        {selectedSale.notes&&<p>Observações: {selectedSale.notes}</p>}
        {selectedSale.status==='COMPLETED' && report?.session.status==='OPEN' && currentSelected && <button
          type="button" className="fx21-cancel-button"
          onClick={()=>startCancel(selectedSale)}><ShieldAlert size={17}/> Cancelar venda (gerente/admin)</button>}
        {selectedSale.status==='CANCELLED'&&<p className="fx21-cancelled">Venda cancelada. Consulte a auditoria para ver a autorização.</p>}
      </>:<div className="stitch-cash-empty">Selecione uma venda para visualizar os detalhes.</div>}
    </aside></div>}
    {tab==='movements'&&<section className="cash-hub-list"><div className="cash-hub-list-heading"><h3>Movimentações do caixa</h3><span>{report?.movementsCount||0} registro(s)</span></div>
      {report?.movements.length?report.movements.map(m=><div className="cash-hub-movement" key={m.id}><span className="cash-hub-row-icon"><Wallet size={17}/></span><div><strong>{movementName(m.type)}</strong><small>{date(m.createdAt)} · {m.user.name}</small><small>{m.reason}{m.notes?` · ${m.notes}`:''}</small></div><b>{['WITHDRAWAL','CASH_REFUND'].includes(m.type)?'− ':''}{money(m.amount)}</b></div>):<p className="cash-hub-none">Nenhuma movimentação neste caixa.</p>}
      {(report?.movementsCount||0)>100&&<p className="cash-hub-none">Exibindo as 100 movimentações mais recentes; o resumo considera todas.</p>}
    </section>}
    {tab==='closed'&&canHistory&&<section className="cash-hub-list"><div className="cash-hub-list-heading"><h3>Caixas anteriores</h3><span>Até 50 turnos recentes</span></div>
      {sessions.filter(s=>s.status==='CLOSED').map(s=><button className="cash-hub-closed" key={s.id} onClick={()=>chooseSession(s.id)}><span className="cash-hub-row-icon"><CheckCircle2 size={17}/></span><span><strong>{date(s.openedAt)}</strong><small>{s.openedBy?.name} · Fechado em {date(s.closedAt)}</small></span><strong>{money(s.closingDeclaredAmount||'0')} contado</strong><ChevronDown size={15}/></button>)}
      {!sessions.some(s=>s.status==='CLOSED')&&<p className="cash-hub-none">Nenhum caixa fechado encontrado.</p>}
    </section>}
    {selectedId&&report&&<div className="cash-hub-footer-note">Caixa fechado em {date(report.session.closedAt)} · Contagem declarada: {money(report.session.closingDeclaredAmount||'0')} · Diferença: {money(Number(report.session.closingDeclaredAmount||0)-Number(report.summary.expectedCash))}</div>}
    {cancelTarget&&<div className="fx21-cancel-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!cancelling)setCancelTarget(null)}}>
      <form className="fx21-cancel-modal" role="dialog" aria-modal="true" aria-labelledby="fx21-cancel-title"
        onSubmit={e=>void confirmCancel(e)} onKeyDown={e=>{if(e.key==='Escape'&&!cancelling)setCancelTarget(null)}}>
        <h3 id="fx21-cancel-title"><ShieldAlert size={22}/> Cancelar venda #{cancelTarget.number}</h3>
        <p>Informe login e senha de um gerente ou administrador. A venda permanecerá no histórico.</p>
        <label>Usuário autorizador<input autoFocus autoComplete="username" value={authorizerUsername} required
          onChange={e=>setAuthorizerUsername(e.target.value)}/></label>
        <label>Senha do autorizador<input type="password" autoComplete="off" value={authorizerPassword} required
          onChange={e=>setAuthorizerPassword(e.target.value)}/></label>
        <label>Motivo do cancelamento<textarea value={cancelReason} minLength={5} maxLength={500} required
          onChange={e=>setCancelReason(e.target.value)}/></label>
        {cancelTarget.external&&<div className="fx21-refund">
          <b>Pix/cartão/outros: este programa NÃO devolve dinheiro automaticamente.</b>
          <label>Referência do estorno já efetuado<input value={refundReference} required
            onChange={e=>setRefundReference(e.target.value)}/></label>
          <label className="fx21-check"><input type="checkbox" checked={externalRefundConfirmed}
            onChange={e=>setExternalRefundConfirmed(e.target.checked)} required/>
            Confirmo que o estorno foi realizado pelo banco/operadora.</label>
        </div>}
        <div className="fx21-cancel-actions">
          <button type="button" onClick={()=>setCancelTarget(null)} disabled={cancelling}>Voltar</button>
          <button type="submit" className="fx21-danger" disabled={cancelling || (cancelTarget.external&&!externalRefundConfirmed)}>
            {cancelling?'Processando...':'Confirmar cancelamento'}</button>
        </div>
      </form>
    </div>}
  </div>
}
