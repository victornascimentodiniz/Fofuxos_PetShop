import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, Banknote, CalendarDays, CreditCard, ReceiptText,
  RefreshCw, ShoppingBag, TrendingUp, Wallet, AlertCircle,
} from 'lucide-react'
import { fetchAnalyticsReport } from '../services/analytics-reports.service'
import type { AnalyticsReport } from '../services/analytics-reports.service'
import { brl, localDate, paymentLabel, rangeForDates } from '../services/reports.service'
import { getApiError } from '../services/management.service'
import '../styles/analytics-reports.css'
import '../styles/revenue-overview-20-32.css'

type Period = 'today' | 'week' | 'month' | 'year' | 'custom'

function startingDate(period: Period): string {
  const d = new Date()
  if (period === 'today') return localDate(d)
  if (period === 'week') d.setDate(d.getDate() - 6)
  if (period === 'month') d.setDate(1)
  if (period === 'year') { d.setMonth(0); d.setDate(1) }
  return localDate(d)
}

const numberValue = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

export default function RevenueOverview() {
  const [period, setPeriod] = useState<Period>('month')
  const [start, setStart] = useState(() => startingDate('month'))
  const [end, setEnd] = useState(() => localDate(new Date()))
  const [sales, setSales] = useState<AnalyticsReport | null>(null)
  const [payments, setPayments] = useState<AnalyticsReport | null>(null)
  const [ticket, setTicket] = useState<AnalyticsReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  const periodValid = useMemo(() => {
    const first = new Date(`${start}T00:00:00`).getTime()
    const last = new Date(`${end}T00:00:00`).getTime()
    return Boolean(start && end && Number.isFinite(first) && Number.isFinite(last) &&
      last >= first && last - first <= 366 * 86400000)
  }, [start, end])

  function selectPeriod(next: Period) {
    setPeriod(next)
    if (next !== 'custom') {
      setStart(startingDate(next))
      setEnd(localDate(new Date()))
    }
  }

  useEffect(() => {
    if (!periodValid) {
      setError('Selecione um período válido de até 366 dias.')
      setSales(null); setPayments(null); setTicket(null)
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    const filters = rangeForDates(start, end)
    Promise.all([
      fetchAnalyticsReport('sales', filters),
      fetchAnalyticsReport('payments', filters),
      fetchAnalyticsReport('ticket', filters),
    ]).then(([salesData, paymentsData, ticketData]) => {
      if (!active) return
      setSales(salesData); setPayments(paymentsData); setTicket(ticketData)
    }).catch((reason: unknown) => {
      if (active) {
        setError(getApiError(reason))
        setSales(null); setPayments(null); setTicket(null)
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [start, end, refresh, periodValid])

  const totals = useMemo(() => {
    const rows = sales?.rows ?? []
    const revenue = rows.reduce((acc, row) => acc + numberValue(row.net), 0)
    const gross = rows.reduce((acc, row) => acc + numberValue(row.gross), 0)
    const discounts = rows.reduce((acc, row) => acc + numberValue(row.discount), 0)
    return { revenue, gross, discounts, count: rows.length, average: rows.length ? revenue / rows.length : 0 }
  }, [sales])
  const methods = payments?.rows ?? []
  const days = useMemo(() => (ticket?.rows ?? [])
    .map((row) => ({ date: String(row.date ?? ''), total: numberValue(row.revenue) }))
    .sort((a, b) => a.date.localeCompare(b.date)), [ticket])
  const maxDay = Math.max(1, ...days.map((d) => d.total))

  return (
    <main className="fx-reports fx-revenue-overview">
      <header className="fx-revenue-heading">
        <div>
          <span className="fx-reports-eyebrow">FOFUXOS GESTÃO / RELATÓRIOS / FATURAMENTO</span>
          <h1><TrendingUp size={28} /> Visão Geral do Faturamento</h1>
          <p>Acompanhe o resultado das vendas registradas no PDV Desktop.</p>
        </div>
        <button type="button" className="fx-revenue-refresh" onClick={() => setRefresh((x) => x + 1)} disabled={loading}>
          <RefreshCw size={17} className={loading ? 'fx-spin' : ''} /> Atualizar
        </button>
      </header>

      <section className="fx-revenue-filters" aria-label="Período do faturamento">
        <div className="fx-revenue-period-buttons">
          {([['today', 'Hoje'], ['week', '7 dias'], ['month', 'Este mês'], ['year', 'Este ano'], ['custom', 'Personalizado']] as const).map(([key, label]) => (
            <button key={key} type="button" className={period === key ? 'is-active' : ''} onClick={() => selectPeriod(key)}>{label}</button>
          ))}
        </div>
        <div className="fx-revenue-dates">
          <CalendarDays size={17} />
          <label>De <input type="date" value={start} max={end} onChange={(e) => { setPeriod('custom'); setStart(e.target.value) }} /></label>
          <label>Até <input type="date" value={end} min={start} onChange={(e) => { setPeriod('custom'); setEnd(e.target.value) }} /></label>
        </div>
      </section>

      {error && <div className="fx-revenue-error" role="alert"><AlertCircle size={19} /> {error}</div>}
      {loading && <p className="fx-revenue-loading" role="status"><RefreshCw size={19} className="fx-spin" /> Consultando o faturamento...</p>}

      {!loading && sales && payments && ticket && <>
        <section className="fx-revenue-kpis" aria-label="Resumo do faturamento">
          {[
            { label: 'Faturamento líquido', value: brl(totals.revenue), subtitle: 'Total das vendas concluídas', icon: TrendingUp, accent: 'green' },
            { label: 'Vendas realizadas', value: totals.count.toLocaleString('pt-BR'), subtitle: 'No período selecionado', icon: ShoppingBag, accent: 'pink' },
            { label: 'Ticket médio', value: brl(totals.average), subtitle: 'Valor médio por venda', icon: ReceiptText, accent: 'blue' },
            { label: 'Descontos concedidos', value: brl(totals.discounts), subtitle: `Bruto: ${brl(totals.gross)}`, icon: Wallet, accent: 'amber' },
          ].map(({ label, value, subtitle, icon: Icon, accent }) => <article className={`fx-revenue-kpi ${accent}`} key={label}>
            <div className="fx-revenue-kpi-label"><span>{label}</span><Icon size={19} /></div>
            <strong>{value}</strong><small>{subtitle}</small>
          </article>)}
        </section>

        <div className="fx-revenue-columns">
          <section className="fx-revenue-panel">
            <div className="fx-revenue-panel-head"><div><h2>Evolução do faturamento</h2><p>Vendas concluídas por dia</p></div>
              <Link to="/relatorios?tipo=ticket">Ver relatório <ArrowRight size={15} /></Link></div>
            {days.length ? <div className="fx-revenue-chart">
              {days.map((day) => <div className="fx-revenue-barrow" key={day.date}>
                <span>{day.date.split('-').reverse().join('/')}</span>
                <div className="fx-revenue-bartrack"><div style={{width:`${day.total / maxDay * 100}%`}} /></div>
                <strong>{brl(day.total)}</strong>
              </div>)}
            </div> : <p className="fx-revenue-empty">Nenhuma venda encontrada nesse período.</p>}
          </section>
          <section className="fx-revenue-panel">
            <div className="fx-revenue-panel-head"><div><h2>Tipos de recebimento</h2><p>Valores dos pagamentos das vendas concluídas</p></div>
              <Link to="/relatorios?tipo=payments">Detalhar <ArrowRight size={15} /></Link></div>
            {methods.length ? <div className="fx-revenue-methods">{methods.map((m) => {
              const share = Math.max(0, Math.min(100, numberValue(m.share)))
              return <div className="fx-revenue-method" key={String(m.method)}>
                <div className="fx-revenue-method-row"><span><CreditCard size={15} /> {paymentLabel(String(m.method))}</span><strong>{brl(numberValue(m.amount))}</strong></div>
                <div className="fx-revenue-bartrack"><div style={{width:`${share}%`}} /></div>
                <small>{share.toLocaleString('pt-BR', {maximumFractionDigits: 1})}% do valor recebido</small>
              </div>
            })}</div> : <p className="fx-revenue-empty">Nenhum recebimento registrado nesse período.</p>}
          </section>
        </div>
        <section className="fx-revenue-shortcuts" aria-label="Acessar relatórios detalhados">
          <h2>Mais relatórios</h2>
          <div>
            <Link to="/relatorios?tipo=sales"><ShoppingBag size={18}/> Vendas realizadas <ArrowRight size={16}/></Link>
            <Link to="/relatorios?tipo=payments"><Banknote size={18}/> Tipo de recebimento <ArrowRight size={16}/></Link>
            <Link to="/relatorios?tipo=cash"><Wallet size={18}/> Vendas por caixa <ArrowRight size={16}/></Link>
            <Link to="/relatorios?tipo=operators"><TrendingUp size={18}/> Por operador <ArrowRight size={16}/></Link>
          </div>
        </section>
        <p className="fx-revenue-disclaimer">Faturamento considera apenas vendas concluídas, já com desconto. Não inclui sangrias, suprimentos nem contas em aberto. Para cobranças pendentes, consulte Financeiro → Contas a Receber. Nenhuma informação fiscal é exibida.</p>
      </>}
    </main>
  )
}
