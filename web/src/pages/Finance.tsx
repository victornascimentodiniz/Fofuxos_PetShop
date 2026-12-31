import ModalPortal from '../components/layout/ModalPortal'
import { useCallback, useEffect, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, ClipboardList, Plus, RefreshCw, Wallet, X } from 'lucide-react'
import { usePermissions } from '../hooks/usePermissions'
import { getApiError } from '../services/management.service'
import { financeService } from '../services/finance.service'
import type { FinanceEntry, FinancePurchase, FinanceStatus, FinanceSummaryRow, FinanceType } from '../services/finance.service'
import '../styles/finance.css'

const brl = (value:string|number) => Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const dateBR = (value:string) => value.slice(0,10).split('-').reverse().join('/')
const statusLabel:Record<FinanceStatus,string> = {OPEN:'Em aberto',PAID:'Pago / recebido',CANCELLED:'Cancelado'}
const initialDate = () => new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)

type EntryForm = {type:FinanceType;description:string;amount:string;dueDate:string;category:string;notes:string}
const blank = ():EntryForm => ({type:'PAYABLE',description:'',amount:'',dueDate:initialDate(),category:'',notes:''})

export default function Finance() {
  const {hasPermission} = usePermissions()
  const [items,setItems] = useState<FinanceEntry[]>([])
  const [summary,setSummary] = useState<FinanceSummaryRow[]>([])
  const [purchases,setPurchases] = useState<FinancePurchase[]>([])
  const [filterType,setFilterType] = useState('')
  const [filterStatus,setFilterStatus] = useState('')
  const [page,setPage] = useState(1)
  const [pages,setPages] = useState(1)
  const [reload,setReload] = useState(0)
  const [loading,setLoading] = useState(false)
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [showForm,setShowForm] = useState(false)
  const [form,setForm] = useState<EntryForm>(blank)
  const [showPurchase,setShowPurchase] = useState(false)
  const [selectedPurchase,setSelectedPurchase] = useState('')
  const [purchaseDue,setPurchaseDue] = useState(initialDate())
  const refresh = useCallback(()=>setReload(v=>v+1),[])
  useEffect(()=>{
    let active=true
    setLoading(true)
    Promise.all([financeService.list(filterType,filterStatus,page),financeService.summary()])
      .then(([listing,totals])=>{if(!active)return;setItems(listing.data);setPages(listing.pagination.totalPages);setSummary(totals)})
      .catch(err=>{if(active)setError(getApiError(err))})
      .finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[filterType,filterStatus,page,reload])
  const total = (type:FinanceType,status:FinanceStatus) => summary.filter(r=>r.type===type&&r.status===status).reduce((a,r)=>a+Number(r.total),0)
  async function create(){
    const amount=form.amount.trim().replace(',','.')
    if(form.description.trim().length<3 || !/^\d{1,13}(\.\d{1,2})?$/.test(amount) || Number(amount)<=0 || !form.dueDate){setError('Informe descrição, valor válido e vencimento.');return}
    if(!hasPermission(form.type==='PAYABLE'?'finance.expense':'finance.income')){setError('Sem permissão para este tipo de lançamento.');return}
    setSaving(true);setError('')
    try{await financeService.create({...form,amount,description:form.description.trim()});setShowForm(false);setNotice('Lançamento registrado com sucesso.');refresh()}
    catch(err){setError(getApiError(err))}finally{setSaving(false)}
  }
  async function openPurchase(){
    setError('');setSelectedPurchase('');setPurchaseDue(initialDate())
    try{setPurchases(await financeService.eligiblePurchases());setShowPurchase(true)}catch(err){setError(getApiError(err))}
  }
  async function linkPurchase(){
    if(!selectedPurchase||!purchaseDue){setError('Selecione a compra e o vencimento.');return}
    setSaving(true);setError('')
    try{await financeService.fromPurchase(selectedPurchase,purchaseDue);setShowPurchase(false);setNotice('Conta vinculada à compra sem alterar o estoque.');refresh()}
    catch(err){setError(getApiError(err))}finally{setSaving(false)}
  }
  async function settle(item:FinanceEntry){
    if(!window.confirm(`Confirmar ${item.type==='PAYABLE'?'pagamento':'recebimento'} de ${brl(item.amount)}?`))return
    const method=window.prompt('Forma de pagamento (opcional):','')
    if(method===null)return
    setSaving(true);setError('')
    try{await financeService.settle(item.id,method);setNotice('Baixa registrada.');refresh()}catch(err){setError(getApiError(err))}finally{setSaving(false)}
  }
  async function cancel(item:FinanceEntry){
    if(!window.confirm('Cancelar este lançamento em aberto? Esta operação será auditada.'))return
    setSaving(true);setError('')
    try{await financeService.cancel(item.id);setNotice('Lançamento cancelado.');refresh()}catch(err){setError(getApiError(err))}finally{setSaving(false)}
  }
  return <div className="finance space-y-6 fx-finance">
    <header className="flex flex-wrap justify-between items-start gap-3">
      <div><p className="text-sm font-semibold text-[#AD4679]">Gestão / Financeiro</p><h1 className="text-3xl font-bold">Financeiro</h1><p className="text-sm text-gray-500">Contas a pagar e receber. Controle gerencial, sem emissão fiscal.</p></div>
      <div className="flex flex-wrap gap-2">
        <button className="finance-btn" onClick={refresh}><RefreshCw size={17}/>Atualizar</button>
        {hasPermission('finance.expense')&&<button className="finance-btn" onClick={()=>void openPurchase()}><ClipboardList size={17}/>Conta de compra</button>}
        {(hasPermission('finance.expense')||hasPermission('finance.income'))&&<button className="finance-btn finance-primary" onClick={()=>{setForm({...blank(),type:hasPermission('finance.expense')?'PAYABLE':'RECEIVABLE'});setError('');setShowForm(true)}}><Plus size={17}/>Novo lançamento</button>}
      </div>
    </header>
    {error&&<p className="finance-alert" role="alert">{error}</p>}
    {notice&&<p className="finance-notice" role="status">{notice}</p>}
    <section className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {([['PAYABLE','OPEN','Contas a pagar',ArrowUpRight],['RECEIVABLE','OPEN','Contas a receber',ArrowDownLeft],['PAYABLE','PAID','Pagamentos registrados',Wallet],['RECEIVABLE','PAID','Recebimentos registrados',Wallet]] as const).map(([type,status,label,Icon])=><div key={`${type}-${status}`} className={`finance-card finance-metric finance-metric--${type==='PAYABLE'?(status==='OPEN'?'payable':'paid'):(status==='OPEN'?'receivable':'received')}`}><div className="flex gap-2 items-center text-sm finance-metric-label"><Icon size={18}/>{label}</div><strong className="text-2xl">{brl(total(type,status))}</strong></div>)}
    </section>
    <div className="finance-card flex flex-wrap gap-3 items-center">
      <label className="finance-label">Tipo<select className="finance-input" value={filterType} onChange={e=>{setFilterType(e.target.value);setPage(1)}}><option value="">Todos</option><option value="PAYABLE">A pagar</option><option value="RECEIVABLE">A receber</option></select></label>
      <label className="finance-label">Situação<select className="finance-input" value={filterStatus} onChange={e=>{setFilterStatus(e.target.value);setPage(1)}}><option value="">Todas</option><option value="OPEN">Em aberto</option><option value="PAID">Pagos / recebidos</option><option value="CANCELLED">Cancelados</option></select></label>
    </div>
    <section className="finance-card overflow-x-auto">
      <h2 className="font-semibold text-lg mb-3">Lançamentos</h2>
      {loading?<p>Carregando...</p>:<table className="w-full text-sm text-left"><thead><tr><th>Descrição</th><th>Tipo</th><th>Vencimento</th><th>Valor</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
        {items.map(item=><tr key={item.id}><td className="font-semibold">{item.description}{item.purchase&&<small className="block text-gray-500">Compra #{item.purchase.number}</small>}</td><td>{item.type==='PAYABLE'?'A pagar':'A receber'}</td><td>{dateBR(item.dueDate)}</td><td>{brl(item.amount)}</td><td><span className={`finance-status finance-status--${item.status==='OPEN'?'open':item.status==='PAID'?'paid':'cancelled'}`}>{statusLabel[item.status]}</span></td><td><div className="flex flex-wrap gap-2">{item.status==='OPEN'&&hasPermission('finance.settlement')&&<button disabled={saving} className="finance-action" onClick={()=>void settle(item)}>Baixar</button>}{item.status==='OPEN'&&hasPermission('finance.reverse')&&<button disabled={saving} className="finance-action" onClick={()=>void cancel(item)}>Cancelar</button>}</div></td></tr>)}
        {!items.length&&<tr><td colSpan={6}>Nenhum lançamento encontrado.</td></tr>}
      </tbody></table>}
      <div className="flex justify-end gap-3 mt-4 items-center"><button className="finance-btn" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>{page} / {pages}</span><button className="finance-btn" disabled={page>=pages} onClick={()=>setPage(p=>p+1)}>Próxima</button></div>
    </section>
    {showForm&&<ModalPortal scope="finance fx-finance"><div className="finance-overlay"><div role="dialog" aria-modal="true" aria-label="Novo lançamento" className="finance-modal"><div className="flex justify-between items-center"><h2 className="text-xl font-bold">Novo lançamento</h2><button onClick={()=>setShowForm(false)} aria-label="Fechar"><X/></button></div><div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
      <label className="finance-label">Tipo<select className="finance-input" value={form.type} onChange={e=>setForm(v=>({...v,type:e.target.value as FinanceType}))}>{hasPermission('finance.expense')&&<option value="PAYABLE">Conta a pagar</option>}{hasPermission('finance.income')&&<option value="RECEIVABLE">Conta a receber</option>}</select></label>
      <label className="finance-label">Vencimento<input className="finance-input" type="date" value={form.dueDate} onChange={e=>setForm(v=>({...v,dueDate:e.target.value}))}/></label>
      <label className="finance-label sm:col-span-2">Descrição<input className="finance-input" maxLength={200} value={form.description} onChange={e=>setForm(v=>({...v,description:e.target.value}))} placeholder="Ex.: energia elétrica"/></label>
      <label className="finance-label">Valor (R$)<input className="finance-input" inputMode="decimal" placeholder="0,00" value={form.amount} onChange={e=>setForm(v=>({...v,amount:e.target.value}))}/></label>
      <label className="finance-label">Categoria<input className="finance-input" maxLength={100} value={form.category} onChange={e=>setForm(v=>({...v,category:e.target.value}))} placeholder="Ex.: Despesas fixas"/></label>
      <label className="finance-label sm:col-span-2">Observações<textarea className="finance-input" maxLength={1000} value={form.notes} onChange={e=>setForm(v=>({...v,notes:e.target.value}))}/></label>
    </div><div className="flex justify-end gap-2 mt-5"><button className="finance-btn" onClick={()=>setShowForm(false)}>Cancelar</button><button disabled={saving} className="finance-btn finance-primary" onClick={()=>void create()}>{saving?'Salvando...':'Salvar'}</button></div></div></div></ModalPortal>}
    {showPurchase&&<ModalPortal scope="finance fx-finance"><div className="finance-overlay"><div role="dialog" aria-modal="true" aria-label="Vincular compra" className="finance-modal"><div className="flex justify-between items-center"><h2 className="text-xl font-bold">Gerar conta de compra</h2><button onClick={()=>setShowPurchase(false)} aria-label="Fechar"><X/></button></div><p className="text-sm text-gray-500 my-3">Cria uma conta a pagar vinculada à compra. Não altera o estoque e impede duplicidade por compra.</p><label className="finance-label">Compra<select className="finance-input" value={selectedPurchase} onChange={e=>setSelectedPurchase(e.target.value)}><option value="">Selecione...</option>{purchases.map(p=><option key={p.id} value={p.id}>#{p.number} · {p.supplier.name} · {brl(p.totalAmount)}</option>)}</select></label><label className="finance-label mt-3">Vencimento<input className="finance-input" type="date" value={purchaseDue} onChange={e=>setPurchaseDue(e.target.value)}/></label><div className="flex justify-end gap-2 mt-5"><button className="finance-btn" onClick={()=>setShowPurchase(false)}>Cancelar</button><button disabled={saving||!selectedPurchase} className="finance-btn finance-primary" onClick={()=>void linkPurchase()}>{saving?'Salvando...':'Vincular compra'}</button></div></div></div></ModalPortal>}
  </div>
}
