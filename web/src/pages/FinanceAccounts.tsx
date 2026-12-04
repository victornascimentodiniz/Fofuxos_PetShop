import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownLeft, ArrowUpRight, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight,
  CircleAlert, ClipboardList, Clock3, FilePlus2, Filter, Plus,
  RefreshCw, Search, ShieldCheck, Trash2, Wallet, X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { usePermissions } from '../hooks/usePermissions'
import { financeService } from '../services/finance.service'
import type { FinanceEntry, FinancePurchase, FinanceStatus, FinanceSummaryRow, FinanceType } from '../services/finance.service'
import { getApiError } from '../services/management.service'
import '../styles/finance-accounts-20-31.css'

type PageMode = 'receber' | 'pagar'
type ModalType = 'create' | 'purchase' | 'settle' | 'cancel' | null
type EntryForm = { description: string; amount: string; dueDate: string; category: string; notes: string }

const currency = (v: string | number) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dateView = (raw: string) => raw?.slice(0, 10).split('-').reverse().join('/') || '—'
const todayISO = () => {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
const emptyForm = (): EntryForm => ({ description: '', amount: '', dueDate: todayISO(), category: '', notes: '' })
const toDecimal = (raw: string) => {
  const clean = raw.trim().replace(/\s/g, '')
  return clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean
}
const statusText = (status: FinanceStatus, isPayable: boolean) => status === 'OPEN' ? 'Em aberto' : status === 'CANCELLED' ? 'Cancelada' : isPayable ? 'Paga' : 'Recebida'

function FinanceAccounts({ mode }: { mode: PageMode }) {
  const type: FinanceType = mode === 'pagar' ? 'PAYABLE' : 'RECEIVABLE'
  const payable = type === 'PAYABLE'
  const title = payable ? 'Contas a Pagar' : 'Contas a Receber'
  const verb = payable ? 'pagamento' : 'recebimento'
  const canCreateCode = payable ? 'finance.expense' : 'finance.income'
  const { hasPermission } = usePermissions()

  const [entries, setEntries] = useState<FinanceEntry[]>([])
  const [summary, setSummary] = useState<FinanceSummaryRow[]>([])
  const [status, setStatus] = useState<FinanceStatus | ''>('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [pageCount, setPageCount] = useState(1)
  const [totalRows, setTotalRows] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [modal, setModal] = useState<ModalType>(null)
  const [form, setForm] = useState<EntryForm>(emptyForm)
  const [selected, setSelected] = useState<FinanceEntry | null>(null)
  const [paymentMethod, setPaymentMethod] = useState('')
  const [purchases, setPurchases] = useState<FinancePurchase[]>([])
  const [purchaseId, setPurchaseId] = useState('')
  const [purchaseDue, setPurchaseDue] = useState(todayISO())

  const refresh = useCallback(() => setRefreshKey(n => n + 1), [])
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    Promise.all([financeService.list(type, status, page), financeService.summary()])
      .then(([res, totals]) => {
        if (!active) return
        setEntries(res.data)
        setPageCount(Math.max(1, res.pagination.totalPages))
        setTotalRows(res.pagination.total)
        setSummary(totals)
      })
      .catch(e => { if (active) setError(getApiError(e)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [type, status, page, refreshKey])

  useEffect(() => { setPage(1); setStatus(''); setQuery(''); setNotice(''); setError(''); setModal(null) }, [type])
  useEffect(() => {
    if (!modal) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) setModal(null) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [modal, saving])

  const group = (s: FinanceStatus) => summary.find(item => item.type === type && item.status === s)
  const sum = (s: FinanceStatus) => Number(group(s)?.total || 0)
  const count = (s: FinanceStatus) => group(s)?.count || 0
  const visible = useMemo(() => {
    const term = query.trim().toLocaleLowerCase('pt-BR')
    if (!term) return entries
    return entries.filter(item => `${item.description} ${item.category || ''} ${item.purchase?.supplier.name || ''}`.toLocaleLowerCase('pt-BR').includes(term))
  }, [entries, query])
  const overdue = (item: FinanceEntry) => item.status === 'OPEN' && item.dueDate.slice(0, 10) < todayISO()

  function openCreate() { setForm(emptyForm()); setError(''); setModal('create') }
  async function openPurchase() {
    setError(''); setPurchaseId(''); setPurchaseDue(todayISO())
    try { setPurchases(await financeService.eligiblePurchases()); setModal('purchase') }
    catch (e) { setError(getApiError(e)) }
  }
  function openSettle(item: FinanceEntry) { setSelected(item); setPaymentMethod(''); setError(''); setModal('settle') }
  function openCancel(item: FinanceEntry) { setSelected(item); setError(''); setModal('cancel') }
  function success(text: string) { setModal(null); setNotice(text); refresh() }

  async function createEntry() {
    const amount = toDecimal(form.amount)
    if (form.description.trim().length < 3 || !/^\d{1,13}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 || !form.dueDate) {
      setError('Informe uma descrição, um valor positivo e a data de vencimento.'); return
    }
    if (!hasPermission(canCreateCode)) { setError('Você não possui permissão para cadastrar esse lançamento.'); return }
    setSaving(true); setError('')
    try {
      await financeService.create({ type, description: form.description.trim(), amount, dueDate: form.dueDate, category: form.category, notes: form.notes })
      success(`${payable ? 'Conta a pagar' : 'Conta a receber'} cadastrada com sucesso.`)
    } catch (e) { setError(getApiError(e)) } finally { setSaving(false) }
  }
  async function linkPurchase() {
    if (!purchaseId || !purchaseDue) { setError('Selecione uma compra e informe o vencimento.'); return }
    setSaving(true); setError('')
    try { await financeService.fromPurchase(purchaseId, purchaseDue); success('Conta a pagar vinculada à compra. O estoque não foi modificado.') }
    catch (e) { setError(getApiError(e)) } finally { setSaving(false) }
  }
  async function settleEntry() {
    if (!selected || !hasPermission('finance.settlement')) return
    setSaving(true); setError('')
    try { await financeService.settle(selected.id, paymentMethod); success(`${payable ? 'Pagamento' : 'Recebimento'} registrado com sucesso.`) }
    catch (e) { setError(getApiError(e)) } finally { setSaving(false) }
  }
  async function cancelEntry() {
    if (!selected || !hasPermission('finance.reverse')) return
    setSaving(true); setError('')
    try { await financeService.cancel(selected.id); success('Lançamento cancelado.') }
    catch (e) { setError(getApiError(e)) } finally { setSaving(false) }
  }

  const modalTitle = modal === 'create' ? `Nova conta a ${payable ? 'pagar' : 'receber'}`
    : modal === 'purchase' ? 'Gerar conta a pagar pela compra'
      : modal === 'settle' ? `Registrar ${verb}` : 'Cancelar lançamento'

  return <div className="fx-fin-accounts">
    <header className="fx-fin-header">
      <div>
        <p className="fx-fin-eyebrow">Financeiro / {title}</p>
        <h1>{title}</h1>
        <p className="fx-fin-muted">{payable ? 'Organize despesas, compras e vencimentos.' : 'Acompanhe valores a receber e registre as baixas gerenciais.'}</p>
      </div>
      <div className="fx-fin-toolbar">
        <button type="button" className="fx-fin-button" onClick={refresh} disabled={loading}><RefreshCw size={17}/> Atualizar</button>
        {payable && hasPermission('finance.expense') && <button type="button" className="fx-fin-button" onClick={() => void openPurchase()}><ClipboardList size={17}/> Conta de compra</button>}
        {hasPermission(canCreateCode) && <button type="button" className="fx-fin-button fx-fin-primary" onClick={openCreate}><Plus size={18}/> Nova conta</button>}
      </div>
    </header>
    <nav className="fx-fin-tabs" aria-label="Seções do financeiro">
      <Link to="/financeiro" className="fx-fin-tab"><Wallet size={17}/> Visão financeira</Link>
      <Link to="/financeiro/receber" aria-current={!payable ? 'page' : undefined} className={`fx-fin-tab ${!payable ? 'is-current' : ''}`}><ArrowDownLeft size={17}/> Contas a receber</Link>
      <Link to="/financeiro/pagar" aria-current={payable ? 'page' : undefined} className={`fx-fin-tab ${payable ? 'is-current' : ''}`}><ArrowUpRight size={17}/> Contas a pagar</Link>
    </nav>

    {notice && <div role="status" className="fx-fin-message is-ok"><CheckCircle2 size={18}/>{notice}<button aria-label="Dispensar aviso" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {error && !modal && <div role="alert" className="fx-fin-message is-error"><CircleAlert size={18}/>{error}<button aria-label="Dispensar erro" onClick={() => setError('')}><X size={16}/></button></div>}
    <section className="fx-fin-stats" aria-label="Resumo financeiro">
      <div className="fx-fin-stat is-focus"><span><Clock3 size={18}/> Em aberto</span><strong>{currency(sum('OPEN'))}</strong><small>{count('OPEN')} lançamento(s)</small></div>
      <div className="fx-fin-stat"><span><CheckCircle2 size={18}/> {payable ? 'Pagas' : 'Recebidas'}</span><strong>{currency(sum('PAID'))}</strong><small>{count('PAID')} lançamento(s)</small></div>
      <div className="fx-fin-stat"><span><Trash2 size={18}/> Canceladas</span><strong>{currency(sum('CANCELLED'))}</strong><small>{count('CANCELLED')} lançamento(s)</small></div>
      <div className="fx-fin-stat"><span><FilePlus2 size={18}/> Registros no filtro</span><strong>{totalRows}</strong><small>Resultados paginados</small></div>
    </section>

    <section className="fx-fin-panel">
      <div className="fx-fin-panel-heading">
        <div><h2>Lista de {title.toLocaleLowerCase('pt-BR')}</h2><p className="fx-fin-muted">Consulte vencimentos, situação e detalhes de cada lançamento.</p></div>
      </div>
      <div className="fx-fin-filters">
        <label><span><Filter size={15}/> Situação</span><select value={status} onChange={e => { setStatus(e.target.value as FinanceStatus | ''); setPage(1) }}>
          <option value="">Todas</option><option value="OPEN">Em aberto</option><option value="PAID">{payable ? 'Pagas' : 'Recebidas'}</option><option value="CANCELLED">Canceladas</option>
        </select></label>
        <label className="fx-fin-search"><span><Search size={15}/> Localizar nesta página</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Descrição, categoria ou fornecedor..." maxLength={120}/></label>
      </div>
      <div className="fx-fin-table-wrap"><table>
        <thead><tr><th>Descrição / Categoria</th><th>Vencimento</th><th>Valor</th><th>Situação</th><th>Baixa</th><th>Ações</th></tr></thead>
        <tbody>{loading ? <tr><td colSpan={6} className="fx-fin-empty">Carregando lançamentos...</td></tr> : visible.length ? visible.map(item => <tr key={item.id}>
          <td><strong>{item.description}</strong><small>{item.purchase ? `Compra #${item.purchase.number} · ${item.purchase.supplier.name}` : item.category || 'Sem categoria'}</small></td>
          <td><span className="fx-fin-date"><CalendarDays size={14}/>{dateView(item.dueDate)}</span></td>
          <td><strong className="fx-fin-money">{currency(item.amount)}</strong></td>
          <td><span className={`fx-fin-pill ${item.status === 'OPEN' ? overdue(item) ? 'is-overdue' : 'is-open' : item.status === 'PAID' ? 'is-paid' : 'is-cancelled'}`}>{overdue(item) ? 'Vencida' : statusText(item.status, payable)}</span></td>
          <td><span className="fx-fin-muted">{item.paidAt ? dateView(item.paidAt) : '—'}</span>{item.paymentMethod && <small>{item.paymentMethod}</small>}</td>
          <td><div className="fx-fin-row-actions">{item.status === 'OPEN' && hasPermission('finance.settlement') && <button type="button" onClick={() => openSettle(item)} disabled={saving} className="fx-fin-small-primary">{payable ? 'Pagar' : 'Receber'}</button>}{item.status === 'OPEN' && hasPermission('finance.reverse') && <button type="button" onClick={() => openCancel(item)} disabled={saving} className="fx-fin-icon-button" title="Cancelar lançamento" aria-label={`Cancelar ${item.description}`}><Trash2 size={16}/></button>}</div></td>
        </tr>) : <tr><td colSpan={6} className="fx-fin-empty">Nenhum lançamento encontrado.</td></tr>}</tbody>
      </table></div>
      <div className="fx-fin-pagination"><span>Página {page} de {pageCount} · {totalRows} registro(s)</span><div><button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1 || loading}><ChevronLeft size={16}/> Anterior</button><button onClick={() => setPage(p => Math.min(pageCount, p + 1))} disabled={page >= pageCount || loading}>Próxima <ChevronRight size={16}/></button></div></div>
    </section>
    <p className="fx-fin-footnote"><ShieldCheck size={16}/> A baixa aqui é gerencial. Ela não registra uma venda no PDV Desktop nem altera diretamente o dinheiro da gaveta do caixa.</p>

    {modal && createPortal(<div className="fx-fin-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setModal(null) }}>
      <section className="fx-fin-dialog" role="dialog" aria-modal="true" aria-label={modalTitle}>
        <div className="fx-fin-dialog-header"><div><p className="fx-fin-eyebrow">Fofuxos · Financeiro</p><h2>{modalTitle}</h2></div><button type="button" disabled={saving} onClick={() => setModal(null)} aria-label="Fechar"><X size={20}/></button></div>
        <div className="fx-fin-dialog-body">
          {error && <div className="fx-fin-message is-error" role="alert"><CircleAlert size={17}/>{error}</div>}
          {modal === 'create' && <form id="fx-fin-create" onSubmit={e => { e.preventDefault(); void createEntry() }} className="fx-fin-form">
            <label className="is-wide">Descrição *<input autoFocus value={form.description} onChange={e => setForm(v => ({ ...v, description: e.target.value }))} placeholder={payable ? 'Ex.: Conta de energia' : 'Ex.: Mensalidade de cliente'} maxLength={200} required/></label>
            <label>Valor (R$) *<input value={form.amount} onChange={e => setForm(v => ({ ...v, amount: e.target.value }))} placeholder="0,00" inputMode="decimal" required/></label>
            <label>Vencimento *<input type="date" value={form.dueDate} onChange={e => setForm(v => ({ ...v, dueDate: e.target.value }))} required/></label>
            <label className="is-wide">Categoria<input value={form.category} onChange={e => setForm(v => ({ ...v, category: e.target.value }))} placeholder={payable ? 'Ex.: Despesas fixas' : 'Ex.: Clientes'} maxLength={100}/></label>
            <label className="is-wide">Observações<textarea rows={3} value={form.notes} onChange={e => setForm(v => ({ ...v, notes: e.target.value }))} maxLength={1000}/></label>
          </form>}
          {modal === 'purchase' && <div className="fx-fin-form">
            <p className="fx-fin-muted is-wide">Escolha uma compra sem conta vinculada. Esta operação apenas gera uma obrigação financeira, sem alterar o estoque.</p>
            <label className="is-wide">Compra<select value={purchaseId} onChange={e => setPurchaseId(e.target.value)}><option value="">Selecione uma compra...</option>{purchases.map(p => <option key={p.id} value={p.id}>#{p.number} · {p.supplier.name} · {currency(p.totalAmount)}</option>)}</select></label>
            <label>Vencimento<input type="date" value={purchaseDue} onChange={e => setPurchaseDue(e.target.value)}/></label>
          </div>}
          {(modal === 'settle' || modal === 'cancel') && selected && <div className="fx-fin-confirm"><p className="fx-fin-muted">{selected.description}</p><strong>{currency(selected.amount)}</strong>{modal === 'settle' ? <label>Forma de {verb} (opcional)<select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}><option value="">Não informada</option><option value="Dinheiro">Dinheiro</option><option value="Pix">Pix</option><option value="Cartão de débito">Cartão de débito</option><option value="Cartão de crédito">Cartão de crédito</option><option value="Transferência">Transferência</option><option value="Boleto">Boleto</option><option value="Outro">Outro</option></select></label> : <p className="fx-fin-muted">O lançamento será marcado como cancelado. Essa ação ficará registrada na auditoria.</p>}</div>}
        </div>
        <div className="fx-fin-dialog-footer"><button className="fx-fin-button" type="button" disabled={saving} onClick={() => setModal(null)}>Voltar</button><button className={`fx-fin-button ${modal === 'cancel' ? 'fx-fin-danger' : 'fx-fin-primary'}`} type={modal === 'create' ? 'submit' : 'button'} form={modal === 'create' ? 'fx-fin-create' : undefined} onClick={modal === 'purchase' ? () => void linkPurchase() : modal === 'settle' ? () => void settleEntry() : modal === 'cancel' ? () => void cancelEntry() : undefined} disabled={saving || (modal === 'purchase' && !purchaseId)}>{saving ? 'Salvando...' : modal === 'create' ? 'Salvar conta' : modal === 'purchase' ? 'Gerar conta' : modal === 'settle' ? `Confirmar ${verb}` : 'Cancelar lançamento'}</button></div>
      </section>
    </div>, document.body)}
  </div>
}

export function AccountsReceivable() { return <FinanceAccounts mode="receber"/> }
export function AccountsPayable() { return <FinanceAccounts mode="pagar"/> }
