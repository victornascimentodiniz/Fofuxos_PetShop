import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {api, money, cashShiftLabel} from './api'
import type { CashShift } from './api'
import PosConfirmDialog from './PosConfirmDialog'
import './fofuxos-20-30.css'
import {Truck,CheckCircle2,Wallet,RefreshCw,Plus,Trash2,AlertTriangle} from 'lucide-react'

type Line={id:string;productId:string;name:string;unitPrice:string;quantity?:string}
type AddressCustomer={name:string;address?:string|null;number?:string|null;neighborhood?:string|null;city?:string|null;state?:string|null;zipCode?:string|null}
type Ready={id:string;pet:{name:string;customer:AddressCustomer};lines:Line[]}
type Product={id:string;name:string;salePrice:string;currentStock:string;unit:string;controlStock:boolean}
type Delivery={id:string;status:'PREPARING'|'OUT_FOR_DELIVERY'|'DELIVERED'|'CANCELLED';driverName:string;address:string;notes:string|null;createdAt:string;dispatchedAt:string|null;deliveredAt:string|null;deliveredByName:string|null;saleId:string|null;visit:{id:string;pet:{name:string;customer:{name:string}};lines:Line[];sale:{id:string;number:number}|null};items:(Line&{quantity:string})[];sale:{number:number}|null}
type Payment='PIX'|'CASH'|'DEBIT_CARD'|'CREDIT_CARD'
type DraftItem={product:Product;quantity:string}
const errorText=(e:unknown)=>e instanceof Error?e.message:'Operação não concluída.'
const statusText:Record<Delivery['status'],string>={PREPARING:'Preparando',OUT_FOR_DELIVERY:'Em rota',DELIVERED:'Entregue',CANCELLED:'Cancelado'}
const formattedAddress=(c:AddressCustomer)=>[ [c.address,c.number].filter(Boolean).join(', '),c.neighborhood,[c.city,c.state].filter(Boolean).join(' - '),c.zipCode?`CEP ${c.zipCode}`:'' ].filter(Boolean).join(' · ')
const parseCash=(value:string)=>{const clean=value.trim().replace(/\s|R\$/g,'');if(!clean)return NaN;const normalized=clean.includes(',')?clean.replace(/\./g,'').replace(',','.'):clean;return Number(normalized)}
const totalOrder=(order:Delivery)=>order.visit.lines.reduce((s,l)=>s+Number(l.unitPrice),0)+order.items.reduce((s,l)=>s+Number(l.unitPrice)*Number(l.quantity),0)

export default function DeliveriesBoard({canSell,cashReady,terminalCode,shift,defaultDriverName,afterPayment}:{canSell:boolean;cashReady:boolean;terminalCode:string;shift?:CashShift|null;defaultDriverName?:string|null;afterPayment:()=>Promise<unknown>}) {
 const [orders,setOrders]=useState<Delivery[]>([])
 const [filter,setFilter]=useState<'ALL'|'PREPARING'|'OUT_FOR_DELIVERY'|'UNPAID'>('ALL')
 const [ready,setReady]=useState<Ready[]>([])
 const [products,setProducts]=useState<Product[]>([])
 const [selectedVisit,setSelectedVisit]=useState('')
 const [driverOverride,setDriverOverride]=useState<string|null>(null)
 const driver=driverOverride??defaultDriverName??''
 const [readyLoaded,setReadyLoaded]=useState(false)
 const [address,setAddress]=useState('')
 const [items,setItems]=useState<DraftItem[]>([])
 const [productSearch,setProductSearch]=useState('')
 const [productId,setProductId]=useState('')
 const [quantity,setQuantity]=useState('1')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const [confirmTask,setConfirmTask]=useState<{type:'dispatch'|'deliver'|'payment';id:string}|null>(null)
 const [payment,setPayment]=useState<Payment>('PIX')
 const [cashReceived,setCashReceived]=useState('')
 const [editing,setEditing]=useState(false)
 const [editItems,setEditItems]=useState<DraftItem[]>([])
 const [editDriver,setEditDriver]=useState('')
 const [editAddress,setEditAddress]=useState('')
 const [recipient,setRecipient]=useState('')
 const [deliveryNote,setDeliveryNote]=useState('')
 const [selectedId,setSelectedId]=useState('')
 const [requestIds,setRequestIds]=useState<Record<string,string>>({})
 const [paymentUncertain,setPaymentUncertain]=useState<string|null>(null)
 const inflight=useRef(false)
 const load=useCallback(async()=>{
  const [d,r]=await Promise.all([api<Delivery[]>('GET',`/bath/deliveries?terminalCode=${encodeURIComponent(terminalCode)}`),api<Ready[]>('GET',`/bath/ready?terminalCode=${encodeURIComponent(terminalCode)}&fulfillmentMode=DELIVERY`)]);setOrders(d);setReady(r);setReadyLoaded(true);setSelectedId(current=>d.some(o=>o.id===current)?current:(d[0]?.id||''))
 },[terminalCode])
 const chooseReady=useCallback((visit:Ready|undefined)=>{
  setSelectedVisit(visit?.id??'')
  setAddress(visit?formattedAddress(visit.pet.customer):'')
  setDriverOverride(null)
  setItems([]);setProductId('');setQuantity('1');setProductSearch('')
 },[])
 const selectedReady=ready.find(v=>v.id===selectedVisit)
 useEffect(()=>{
  // Auto-seleciona o primeiro pet pronto; nunca reseta um rascunho ainda válido.
  if(!ready.some(v=>v.id===selectedVisit) && (ready.length>0 || selectedVisit)) chooseReady(ready[0])
 },[ready,selectedVisit,chooseReady])
 useEffect(()=>{void load().catch(e=>setError(errorText(e)))},[load])
 useEffect(()=>{void api<Product[]>('GET',`/pos/sales/products?search=${encodeURIComponent(productSearch)}`).then(setProducts).catch(()=>{})},[productSearch])
 const selected=useMemo(()=>orders.find(o=>o.id===selectedId),[orders,selectedId])
 const unbilled=orders.filter(o=>o.status!=='CANCELLED'&&!o.saleId)
 const pendingTotal=unbilled.reduce((s,o)=>s+totalOrder(o),0)
 const visibleOrders=orders.filter(o=>filter==='ALL'?true:filter==='UNPAID'?!o.saleId&&o.status!=='CANCELLED':o.status===filter)
 const cashTotal=selected?totalOrder(selected):0
 const cashValue=parseCash(cashReceived)
 const cashChange=Number.isFinite(cashValue)?Math.max(0,cashValue-cashTotal):0
 const cashValid=payment!=='CASH'||(Number.isFinite(cashValue)&&cashValue>=cashTotal)
 async function perform(action:()=>Promise<unknown>,success:string){if(inflight.current)return;inflight.current=true;setBusy(true);setError('');setNotice('');try{await action();await load();setNotice(success)}catch(e){setError(errorText(e))}finally{setBusy(false);inflight.current=false}}
 const addProduct=()=>{
  const product=products.find(p=>p.id===productId)
  const amount=Number(quantity)
  if(!product||!product.controlStock||!Number.isFinite(amount)||amount<=0||amount>999999||Math.round(amount*1000)!==amount*1000){setError('Selecione produto físico e quantidade válida.');return}
  if(items.some(i=>i.product.id===product.id)){setError('Produto já adicionado; remova e inclua novamente com a quantidade total.');return}
  setItems(prev=>[...prev,{product,quantity:amount.toFixed(3)}]);setProductId('');setQuantity('1')
 }
 const startEditing=(o:Delivery)=>{
  setEditDriver(o.driverName);setEditAddress(o.address)
  setEditItems(o.items.map(i=>({product:{id:i.productId,name:i.name,salePrice:i.unitPrice,currentStock:'0',unit:'UN',controlStock:true},quantity:i.quantity})))
  setEditing(true);setError('')
 }
 const addEditProduct=()=>{
  const p=products.find(x=>x.id===productId);const q=Number(quantity)
  if(!p||!p.controlStock||!Number.isFinite(q)||q<=0||Math.round(q*1000)!==q*1000){setError('Escolha uma mercadoria e quantidade valida.');return}
  if(editItems.some(i=>i.product.id===p.id)){setError('Este produto ja esta no pedido. Remova-o para alterar a quantidade.');return}
  setEditItems(old=>[...old,{product:p,quantity:q.toFixed(3)}]);setQuantity('1');setProductId('');setError('')
 }
 const saveEdit=(o:Delivery)=>void perform(async()=>{
  if(!editDriver.trim()||!editAddress.trim())throw new Error('Informe entregador e endereco.');
  await api('POST',`/bath/deliveries/${o.id}/update`,{terminalCode,driverName:editDriver.trim(),address:editAddress.trim(),items:editItems.map(i=>({productId:i.product.id,quantity:i.quantity}))})
  setEditing(false)
 },'Pedido atualizado. Confira o resumo antes de liberar a saida.')
 const create=()=>void perform(async()=>{
  if(!cashReady||!canSell)throw new Error('Abra o caixa em seu nome para preparar a entrega.')
  if(!selectedReady||!driver.trim()||!address.trim())throw new Error('Selecione um pet pronto, entregador e endereço.')
  const order=await api<Delivery>('POST','/bath/deliveries',{terminalCode,visitId:selectedVisit,driverName:driver.trim(),address:address.trim(),items:items.map(i=>({productId:i.product.id,quantity:i.quantity}))})
  setSelectedId(order.id);setReady(old=>old.filter(v=>v.id!==selectedVisit));chooseReady(undefined)
 },'Entrega preparada. Confira os produtos e confirme a saída quando o entregador retirar o pet.')
 const dispatch=(o:Delivery)=>setConfirmTask({type:'dispatch',id:o.id})
 const confirm=(o:Delivery)=>setConfirmTask({type:'deliver',id:o.id})
 const settle=async(o:Delivery,approved=false)=>{
  if(busy||!canSell||!cashReady)return setError('Abra o caixa com um operador autorizado para registrar o recebimento.')
  const total=totalOrder(o)
  if(o.saleId)return setError('Esta entrega já está paga.')
  if(!['OUT_FOR_DELIVERY','DELIVERED'].includes(o.status))return setError('Confirme a saída para entrega antes de receber.')
  const received=parseCash(cashReceived)
  if(payment==='CASH'&&(!Number.isFinite(received)||received<total))return setError('Dinheiro recebido é inferior ao total.')
  if(!approved){setConfirmTask({type:'payment',id:o.id});return}
  if(inflight.current)return;inflight.current=true;setBusy(true);setError('')
  const id=requestIds[o.id]||crypto.randomUUID();setRequestIds(prev=>({...prev,[o.id]:id}))
  try{
   await api('POST','/pos/sales',{deliveryOrderId:o.id,bathVisitId:o.visit.id,clientRequestId:id,terminalCode,items:[],payments:[{method:payment,amount:total.toFixed(2),...(payment==='CASH'?{receivedAmount:received.toFixed(2)}:{})}]})
   setPaymentUncertain(null);setRequestIds(prev=>{const copy={...prev};delete copy[o.id];return copy});setCashReceived('')
   await load();await afterPayment();setNotice('Recebimento registrado no caixa. A cobrança da entrega foi concluída.')
  }catch(e){setPaymentUncertain(o.id);setError(`${errorText(e)} Se houve queda de conexão, não gere outro pedido: confira a entrega antes de reenviar. O mesmo identificador será reutilizado.`)}
  finally{inflight.current=false;setBusy(false)}
 }
 const confirmCurrentTask=()=>{
  const task=confirmTask
  setConfirmTask(null)
  if(!task) return
  const o=orders.find(order=>order.id===task.id)
  if(!o){setError('Entrega não encontrada. Atualize a lista.');return}
  if(task.type==='dispatch') void perform(()=>api('POST',`/bath/deliveries/${o.id}/dispatch`,{terminalCode}),'Saída registrada; baia liberada. Pagamento e confirmação de entrega seguem separados.')
  else if(task.type==='deliver') void perform(()=>api('POST',`/bath/deliveries/${o.id}/confirm`,{terminalCode,recipient:recipient.trim(),notes:deliveryNote.trim()}),'Entrega confirmada. Caso não tenha pagamento, a pendência financeira permanece.')
  else void settle(o,true)
 }
 const taskOrder=confirmTask?orders.find(order=>order.id===confirmTask.id):null
 return <div className="delivery-page">
  <PosConfirmDialog open={!!confirmTask} intent={confirmTask?.type==='dispatch'?'warning':'payment'} title={confirmTask?.type==='dispatch'?'Confirmar saída para entrega':confirmTask?.type==='deliver'?'Confirmar entrega do pet':'Confirmar recebimento da entrega'} summary={taskOrder?.visit.pet.name} description={confirmTask?.type==='dispatch'?`A baia será liberada e ${taskOrder?.items.length??0} mercadoria(s) terão baixa de estoque.`:confirmTask?.type==='deliver'?'O pet será marcado como entregue. Isso não registra pagamento automaticamente.':`Total: ${money(taskOrder?totalOrder(taskOrder):0)} • ${payment==='CASH'?'Dinheiro':payment==='PIX'?'Pix':payment==='DEBIT_CARD'?'Débito':'Crédito'}. Confira o recebimento antes de continuar.`} warning={confirmTask?.type==='dispatch'?'O estoque será movimentado definitivamente no momento da saída.':undefined} confirmText={confirmTask?.type==='dispatch'?'Confirmar saída':confirmTask?.type==='deliver'?'Confirmar entrega':'Registrar pagamento'} busy={busy} onCancel={()=>setConfirmTask(null)} onConfirm={confirmCurrentTask} />
  <div className="delivery-head"><div><h2><Truck size={25}/> Entregas e Recebimentos</h2><p>Baia, saída, entrega e pagamento são situações independentes.</p></div><button className="bath-btn bath-outline" disabled={busy} onClick={()=>void load().catch(e=>setError(errorText(e)))}><RefreshCw size={16}/> Atualizar</button></div>
  <div className="delivery-stats"><div><small>Em preparação / rota</small><strong>{orders.filter(o=>o.status==='PREPARING'||o.status==='OUT_FOR_DELIVERY').length}</strong></div><div><small>Entregues sem receber</small><strong>{orders.filter(o=>o.status==='DELIVERED'&&!o.saleId).length}</strong></div><div><small>Saldo pendente</small><strong>{money(pendingTotal)}</strong></div></div>
  {error&&<div className="delivery-error"><AlertTriangle size={17}/>{error}</div>}{notice&&<div className="delivery-notice">{notice}</div>}
  <section className="delivery-ready-queue delivery-priority">
    <div className="delivery-priority-head">
      <div><h3>Prontos para entrega ({ready.length})</h3><p>{ready.length ? 'Selecione o pet e confira os dados para preparar a entrega.' : readyLoaded ? 'Nenhum pet pronto para entrega externa neste caixa.' : error ? 'Não foi possível consultar os pets prontos. Atualize a página.' : 'Consultando pets prontos...'}</p></div>
      <div className="delivery-shift-info"><span>Turno: <strong>{cashShiftLabel(shift)}</strong></span><span>Entregador padrão: <strong>{defaultDriverName||'Não definido'}</strong></span></div>
    </div>
    {ready.length>0&&<div className="delivery-ready-cards">{ready.map(v=><button type="button" key={v.id} disabled={busy} aria-pressed={selectedVisit===v.id} className={'delivery-ready-card '+(selectedVisit===v.id?'active':'')} onClick={()=>{if(selectedVisit!==v.id){chooseReady(v);setError('')}}}>
      <strong>{v.pet.name}</strong><small>{v.pet.customer.name}</small><span>{money(v.lines.reduce((n,l)=>n+Number(l.unitPrice),0))} · Preparar entrega</span>
    </button>)}</div>}
    {selectedReady&&<section className="delivery-card delivery-create delivery-ready-form" aria-label="Preparar nova entrega">
      <div className="delivery-ready-form-title"><h3>Preparar entrega de {selectedReady.pet.name}</h3><strong>{money(selectedReady.lines.reduce((n,l)=>n+Number(l.unitPrice),0))} em serviços</strong></div>
      <div className="delivery-ready-fields">
        <label>Entregador<input value={driver} onChange={e=>setDriverOverride(e.target.value)} maxLength={120} placeholder="Nome do entregador" disabled={busy}/></label>
        <label>Endereço da entrega<input value={address} onChange={e=>setAddress(e.target.value)} maxLength={300} placeholder="Rua, número, bairro e cidade" disabled={busy}/></label>
      </div>
      {defaultDriverName&&driver!==defaultDriverName&&<button type="button" className="bath-btn bath-outline delivery-use-default" disabled={busy} onClick={()=>setDriverOverride(null)}>Usar entregador padrão: {defaultDriverName}</button>}
      <h4>Produtos para levar junto (opcional)</h4>
      <input value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="Procurar ração, petisco, acessório..." disabled={busy}/>
      <div className="delivery-line"><select value={productId} onChange={e=>setProductId(e.target.value)} disabled={busy}><option value="">Selecione um produto</option>{products.filter(p=>p.controlStock).map(x=><option key={x.id} value={x.id}>{x.name} — {money(x.salePrice)}</option>)}</select><input className="delivery-qty" aria-label="Quantidade" value={quantity} onChange={e=>setQuantity(e.target.value)} type="number" min="0.001" step="0.001" disabled={busy}/><button aria-label="Adicionar produto" className="bath-btn bath-outline" onClick={addProduct} disabled={busy}><Plus size={17}/></button></div>
      {items.map(i=><div className="delivery-added" key={i.product.id}><span>{i.product.name} · {i.quantity} × {money(i.product.salePrice)}</span><button aria-label={`Remover ${i.product.name}`} onClick={()=>setItems(old=>old.filter(x=>x.product.id!==i.product.id))} disabled={busy}><Trash2 size={16}/></button></div>)}
      <div className="delivery-ready-submit"><span>Total do pedido <strong>{money(selectedReady.lines.reduce((n,l)=>n+Number(l.unitPrice),0)+items.reduce((n,i)=>n+Number(i.product.salePrice)*Number(i.quantity),0))}</strong></span><button className="bath-btn bath-green" disabled={busy||!canSell||!cashReady||!driver.trim()||!address.trim()} onClick={create}>Preparar pedido</button></div>
      <small>{!cashReady ? 'Abra o caixa em seu nome para preparar a entrega.' : 'Confira o endereço e o entregador. A preparação não movimenta o estoque.'}</small>
    </section>}
  </section>
  <div className="stitch-delivery-filters" aria-label="Filtrar entregas"><button className={filter==='ALL'?'active':''} onClick={()=>setFilter('ALL')}>Todas ({orders.length})</button><button className={filter==='PREPARING'?'active':''} onClick={()=>setFilter('PREPARING')}>Em preparação</button><button className={filter==='OUT_FOR_DELIVERY'?'active':''} onClick={()=>setFilter('OUT_FOR_DELIVERY')}>Em rota</button><button className={filter==='UNPAID'?'active':''} onClick={()=>setFilter('UNPAID')}>Pagamento pendente</button></div>
  <div className="delivery-cols"><section className="delivery-card delivery-tracking"><h3>Acompanhar entregas</h3>{orders.length===0&&<p>Nenhuma entrega preparada neste caixa. As entregas de turnos anteriores continuam no histórico gerencial do Web.</p>}
  <div className="delivery-list">{visibleOrders.map(o=><button className={'delivery-order '+(selectedId===o.id?'delivery-selected':'')} key={o.id} onClick={()=>{setSelectedId(o.id);setRecipient('');setDeliveryNote('');setCashReceived('');setPayment('PIX');setEditing(false)}}><span><b>{o.visit.pet.name}</b><small>{o.visit.pet.customer.name} · {o.driverName}</small></span><span><b>{money(totalOrder(o))}</b><small>{statusText[o.status]} · {o.saleId?'Pago':'A receber'}</small></span></button>)}</div>
  {selected&&<div className="delivery-selected-info"><h3>🐾 {selected.visit.pet.name}</h3><p><strong>Entregador:</strong> {selected.driverName}</p><p><strong>Destino:</strong> {selected.address}</p>
   <h4>Serviços</h4>{selected.visit.lines.map(l=><div className="delivery-row" key={l.id}><span>{l.name}</span><b>{money(l.unitPrice)}</b></div>)}
   <h4>Produtos extras</h4>{selected.items.map(l=><div className="delivery-row" key={l.id}><span>{l.name} · {l.quantity}</span><b>{money(Number(l.quantity)*Number(l.unitPrice))}</b></div>)}
   <div className="delivery-total"><span>Total do pedido</span><strong>{money(totalOrder(selected))}</strong></div>
   {selected.status==='PREPARING'&&!editing&&<button className="bath-btn bath-outline delivery-wide" disabled={busy||!canSell} onClick={()=>startEditing(selected)}><Plus size={16}/> Editar pedido / acrescentar produtos</button>}
   {selected.status==='PREPARING'&&editing&&<div className="delivery-edit"><h4>Editar antes da saída</h4><label>Entregador<input value={editDriver} onChange={e=>setEditDriver(e.target.value)} maxLength={120}/></label><label>Endereço<input value={editAddress} onChange={e=>setEditAddress(e.target.value)} maxLength={300}/></label><h4>Mercadorias do pedido</h4>{editItems.map(i=><div className="delivery-added" key={i.product.id}><span>{i.product.name} · {i.quantity} × {money(i.product.salePrice)}</span><button aria-label={`Remover ${i.product.name}`} onClick={()=>setEditItems(old=>old.filter(x=>x.product.id!==i.product.id))}><Trash2 size={16}/></button></div>)}<input value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="Buscar produto para acrescentar"/><div className="delivery-line"><select value={productId} onChange={e=>setProductId(e.target.value)}><option value="">Selecionar mercadoria</option>{products.filter(p=>p.controlStock).map(p=><option key={p.id} value={p.id}>{p.name} — {money(p.salePrice)}</option>)}</select><input className="delivery-qty" value={quantity} onChange={e=>setQuantity(e.target.value)} type="number" min="0.001" step="0.001" aria-label="Quantidade"/><button className="bath-btn bath-blue" onClick={addEditProduct}><Plus size={16}/></button></div><div className="delivery-edit-actions"><button className="bath-btn bath-outline" onClick={()=>setEditing(false)} disabled={busy}>Cancelar edição</button><button className="bath-btn bath-green" onClick={()=>saveEdit(selected)} disabled={busy}>Salvar pedido</button></div><small>Após a saída, as mercadorias não podem ser editadas nesta tela porque o estoque já foi baixado.</small></div>}

   {selected.status==='PREPARING'&&!editing&&<button className="bath-btn bath-blue delivery-wide" disabled={busy||!canSell} onClick={()=>dispatch(selected)}><Truck size={16}/> Confirmar saída e liberar baia</button>}
   {selected.status==='OUT_FOR_DELIVERY'&&<><label>Quem recebeu o pet<input value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="Nome do recebedor" maxLength={120}/></label><label>Observações da entrega<input value={deliveryNote} onChange={e=>setDeliveryNote(e.target.value)} maxLength={500}/></label><button className="bath-btn bath-green delivery-wide" disabled={busy} onClick={()=>confirm(selected)}><CheckCircle2 size={16}/> Confirmar entrega do pet</button></>}
   {!selected.saleId&&['OUT_FOR_DELIVERY','DELIVERED'].includes(selected.status)&&<div className="delivery-payment"><h4><Wallet size={16}/> Recebimento pendente</h4><p>Registre apenas depois de confirmar que o valor foi recebido. Pode ocorrer antes ou depois da entrega.</p><label>Forma de pagamento<select value={payment} onChange={e=>setPayment(e.target.value as Payment)}><option value="PIX">Pix</option><option value="CASH">Dinheiro</option><option value="DEBIT_CARD">Débito</option><option value="CREDIT_CARD">Crédito</option></select></label>{payment==='CASH'&&<div className="delivery-cash"><label htmlFor="delivery-cash-input">Valor recebido pelo entregador (R$)</label><input id="delivery-cash-input" type="text" inputMode="decimal" autoComplete="off" value={cashReceived} onChange={e=>setCashReceived(e.target.value)} placeholder="Ex.: 200,00" aria-invalid={cashReceived.length>0&&!cashValid}/><div className="delivery-cash-quick"><button type="button" onClick={()=>setCashReceived(cashTotal.toFixed(2).replace('.',','))}>Valor exato</button><button type="button" onClick={()=>setCashReceived((Math.ceil(cashTotal/10)*10).toFixed(2).replace('.',','))}>Arredondar para R$ 10</button></div><div className="delivery-change"><span>Troco a devolver</span><strong>{money(cashChange)}</strong></div>{cashReceived!==''&&!cashValid&&<small className="delivery-cash-warning">Informe um valor recebido igual ou maior que o total.</small>}</div>}<button className="bath-btn bath-green delivery-wide" disabled={busy||!canSell||!cashReady||!cashValid} onClick={()=>void settle(selected)}>{paymentUncertain===selected.id?'Reenviar mesma cobrança':'Confirmar recebimento'} · {money(totalOrder(selected))}</button>{!cashReady&&<small>Abra o caixa em seu nome para registrar o recebimento.</small>}</div>}
   {selected.saleId&&<div className="delivery-paid"><CheckCircle2 size={16}/> Pagamento registrado na venda #{selected.sale?.number||'—'}.</div>}
   {selected.status==='DELIVERED'&&<div className="delivery-paid">Pet entregue{selected.saleId?' e pago.':'; pagamento permanece pendente.'}</div>}
  </div>}</section></div>
 </div>
}
