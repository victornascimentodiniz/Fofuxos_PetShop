import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle, ArrowDownLeft, ArrowRight, ArrowUpRight, Banknote,
  CalendarDays, CreditCard, ReceiptText, RefreshCw, ShoppingBag,
  TrendingUp, Wallet,
} from 'lucide-react'
import { fetchAnalyticsReport } from '../services/analytics-reports.service'
import type { AnalyticsReport } from '../services/analytics-reports.service'
import { brl, localDate, paymentLabel, rangeForDates } from '../services/reports.service'
import { fetchFinanceGeneralReport } from '../services/finance-general-report.service'
import type { GeneralFinanceReport } from '../services/finance-general-report.service'
import { getApiError } from '../services/management.service'
import '../styles/analytics-reports.css'
import '../styles/revenue-overview-20-32.css'
import '../styles/revenue-general-20-33.css'

type Period = 'today' | 'week' | 'month' | 'year' | 'custom'

function startingDate(period: Period): string {
  const d = new Date()
  if (period === 'today') return localDate(d)
  if (period === 'week') d.setDate(d.getDate() - 6)
  if (period === 'month') d.setDate(1)
  if (period === 'year') { d.setMonth(0); d.setDate(1) }
  return localDate(d)
}

const value = (raw: unknown): number => {
  const numeric = Number(raw)
  return Number.isFinite(numeric) ? numeric : 0
}

export default function RevenueOverview() {
  const [period, setPeriod] = useState<Period>('month')
  const [start, setStart] = useState(() => startingDate('month'))
  const [end, setEnd] = useState(() => localDate(new Date()))
  const [general, setGeneral] = useState<GeneralFinanceReport | null>(null)
  const [methodsReport, setMethodsReport] = useState<AnalyticsReport | null>(null)
  const [dailyReport, setDailyReport] = useState<AnalyticsReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [detailsWarning, setDetailsWarning] = useState('')
  const [refresh, setRefresh] = useState(0)

  const periodValid = useMemo(() => {
    const first = new Date(`${start}T00:00:00`).getTime()
    const last = new Date(`${end}T00:00:00`).getTime()
    return Boolean(start && end && Number.isFinite(first) && Number.isFinite(last) &&
      last >= first && last - first < 366 * 86400000)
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
      setGeneral(null); setDailyReport(null); setMethodsReport(null)
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    setDetailsWarning('')
    const filters = rangeForDates(start, end)
    Promise.allSettled([
      fetchFinanceGeneralReport(start, end),
      fetchAnalyticsReport('payments', filters),
      fetchAnalyticsReport('ticket', filters),
    ]).then(([financeResult, methodsResult, dailyResult]) => {
      if (!active) return
      if (financeResult.status === 'rejected') {
        setError(getApiError(financeResult.reason))
        setGeneral(null)
      } else {
        setGeneral(financeResult.value)
      }
      setMethodsReport(methodsResult.status === 'fulfilled' ? methodsResult.value : null)
      setDailyReport(dailyResult.status === 'fulfilled' ? dailyResult.value : null)
      if (methodsResult.status === 'rejected' || dailyResult.status === 'rejected') {
        setDetailsWarning('Alguns gráficos não puderam ser carregados. Os totais financeiros acima permanecem disponíveis.')
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [start, end, refresh, periodValid])

  const days = useMemo(() => (dailyReport?.rows ?? [])
    .map((row) => ({ date: String(row.date ?? ''), total: value(row.revenue) }))
    .sort((a, b) => a.date.localeCompare(b.date)), [dailyReport])
  const maxDay = Math.max(1, ...days.map((item) => item.total))
  const methods = methodsReport?.rows ?? []
  const net = general ? value(general.cashFlow.net) : 0
  const ticket = general && general.sales.count ? value(general.sales.net) / general.sales.count : 0

  return <main className="fx-reports fx-revenue-overview fx-revenue-general">
    <header className="fx-revenue-heading">
      <div>
        <span className="fx-reports-eyebrow">FOFUXOS GESTÃO / RELATÓRIOS / FATURAMENTO</span>
        <h1><TrendingUp size={28} /> Faturamento Geral</h1>
        <p>Vendas do PDV Desktop, contas a pagar e a receber, com visão integrada do caixa.</p>
      </div>
      <button type="button" className="fx-revenue-refresh" onClick={() => setRefresh((x) => x + 1)} disabled={loading}>
        <RefreshCw size={17} className={loading ? 'fx-spin' : ''} /> Atualizar
      </button>
    </header>

    <section className="fx-revenue-filters" aria-label="Período do relatório">
      <div className="fx-revenue-period-buttons">
        {([['today','Hoje'],['week','7 dias'],['month','Este mês'],['year','Este ano'],['custom','Personalizado']] as const).map(([key,label]) =>
          <button key={key} type="button" className={period === key ? 'is-active' : ''} onClick={() => selectPeriod(key)}>{label}</button>)}
      </div>
      <div className="fx-revenue-dates">
        <CalendarDays size={17}/>
        <label>De <input type="date" value={start} max={end} onChange={(e) => { setPeriod('custom'); setStart(e.target.value) }}/></label>
        <label>Até <input type="date" value={end} min={start} onChange={(e) => { setPeriod('custom'); setEnd(e.target.value) }}/></label>
      </div>
    </section>

    {error && <div className="fx-revenue-error" role="alert"><AlertCircle size={19}/>{error}</div>}
    {loading && <p className="fx-revenue-loading" role="status"><RefreshCw size={19} className="fx-spin"/> Consultando os valores...</p>}

    {!loading && general && <>
      <section className="fx-revenue-kpis" aria-label="Indicadores do faturamento geral">
        {[
          { label: 'Faturamento das vendas', amount: general.sales.net, detail: `${general.sales.count} venda(s) concluída(s)`, icon: ShoppingBag, accent:'green' },
          { label: 'Recebimentos no período', amount: general.receipts.total, detail: 'PDV + baixas de contas a receber', icon:ArrowDownLeft, accent:'blue' },
          { label: 'Contas a receber abertas', amount: general.receivables.openDue, detail: `${general.receivables.count} conta(s) vencendo no período`, icon:Wallet, accent:'amber' },
          { label: 'Contas a pagar abertas', amount: general.payables.openDue, detail: `${general.payables.count} conta(s) vencendo no período`, icon:ReceiptText, accent:'pink' },
          { label: 'Contas pagas no período', amount: general.payables.paid, detail: 'Baixas efetivadas de contas a pagar', icon:ArrowUpRight, accent:'pink' },
          { label: 'Saldo das movimentações', amount: general.cashFlow.net, detail: 'Recebimentos registrados − pagamentos de contas', icon:TrendingUp, accent:net < 0 ? 'negative':'green' },
        ].map(({label,amount,detail,icon:Icon,accent}) =>
          <article className={`fx-revenue-kpi ${accent}`} key={label}>
            <div className="fx-revenue-kpi-label"><span>{label}</span><Icon size={19}/></div>
            <strong>{brl(value(amount))}</strong>
            <small>{detail}</small>
          </article>)}
      </section>

      <section className="fx-revenue-breakdown" aria-label="Origem dos recebimentos">
        <div className="fx-revenue-breakdown-head"><div><h2>De onde veio o dinheiro?</h2><p>Recebimentos no período, sem adicionar o faturamento novamente</p></div><Wallet size={21}/></div>
        <div className="fx-revenue-breakdown-items">
          <div><span>Recebido nas vendas do PDV</span><strong>{brl(value(general.receipts.pdv))}</strong></div>
          <div><span>Baixas de contas a receber</span><strong>{brl(value(general.receipts.financial))}</strong></div>
          <div className="fx-revenue-breakdown-total"><span>Total de recebimentos</span><strong>{brl(value(general.receipts.total))}</strong></div>
          <div><span>Pagamentos de contas efetuados</span><strong>− {brl(value(general.payables.paid))}</strong></div>
          <div className="fx-revenue-breakdown-total"><span>Saldo das movimentações</span><strong className={net < 0 ? 'fx-negative' : ''}>{brl(net)}</strong></div>
        </div>
      </section>

      <section className="fx-revenue-mini-kpis" aria-label="Indicadores complementares das vendas">
        <div><span>Ticket médio</span><strong>{brl(ticket)}</strong></div>
        <div><span>Descontos nas vendas</span><strong>{brl(value(general.sales.discounts))}</strong></div>
        <div><span>Valor bruto das vendas</span><strong>{brl(value(general.sales.gross))}</strong></div>
      </section>

      {detailsWarning && <p className="fx-revenue-detail-warning" role="status"><AlertCircle size={17}/>{detailsWarning}</p>}
      <div className="fx-revenue-columns">
        <section className="fx-revenue-panel">
          <div className="fx-revenue-panel-head"><div><h2>Evolução das vendas</h2><p>Faturamento por dia de venda</p></div><Link to="/relatorios?tipo=ticket">Detalhar <ArrowRight size={15}/></Link></div>
          {days.length ? <div className="fx-revenue-chart">
            {days.map((day) => <div className="fx-revenue-barrow" key={day.date}>
              <span>{day.date.split('-').reverse().join('/')}</span>
              <div className="fx-revenue-bartrack"><div style={{ width: `${day.total / maxDay * 100}%` }}/></div>
              <strong>{brl(day.total)}</strong>
            </div>)}
          </div> : <p className="fx-revenue-empty">Sem dados diários neste período.</p>}
        </section>
        <section className="fx-revenue-panel">
          <div className="fx-revenue-panel-head"><div><h2>Meios de pagamento do PDV</h2><p>Distribuição dos pagamentos ligados às vendas</p></div><Link to="/relatorios?tipo=payments">Detalhar <ArrowRight size={15}/></Link></div>
          {methods.length ? <div className="fx-revenue-methods">{methods.map((item) => {
            const share = Math.max(0, Math.min(100, value(item.share)))
            return <div className="fx-revenue-method" key={String(item.method)}>
              <div className="fx-revenue-method-row"><span><CreditCard size={15}/>{paymentLabel(String(item.method))}</span><strong>{brl(value(item.amount))}</strong></div>
              <div className="fx-revenue-bartrack"><div style={{width:`${share}%`}}/></div>
              <small>{share.toLocaleString('pt-BR',{maximumFractionDigits:1})}% dos pagamentos de vendas</small>
            </div>
          })}</div> : <p className="fx-revenue-empty">Sem pagamentos detalhados neste período.</p>}
        </section>
      </div>

      <section className="fx-revenue-shortcuts" aria-label="Abrir relatórios e contas">
        <h2>Ver detalhes</h2>
        <div className="fx-general-shortcuts">
          <Link to="/relatorios?tipo=sales"><ShoppingBag size={18}/> Vendas do PDV <ArrowRight size={16}/></Link>
          <Link to="/relatorios?tipo=payments"><Banknote size={18}/> Meios de pagamento <ArrowRight size={16}/></Link>
          <Link to="/financeiro/receber"><ArrowDownLeft size={18}/> Contas a receber <ArrowRight size={16}/></Link>
          <Link to="/financeiro/pagar"><ArrowUpRight size={18}/> Contas a pagar <ArrowRight size={16}/></Link>
        </div>
      </section>
      <p className="fx-revenue-disclaimer">Faturamento considera somente vendas concluídas, pela data de venda. Recebimentos do PDV são pagamentos registrados no sistema, ainda não necessariamente conciliados com bancos e operadoras. Contas recebidas/pagas são filtradas pela data da baixa; contas abertas, pela data de vencimento no período (situação atual). Sangrias e suprimentos não entram neste saldo. Receitas registradas manualmente não possuem vínculo automático com vendas: não lance novamente no financeiro valores já recebidos no PDV. O saldo não representa lucro contábil ou saldo bancário. Sem emissão ou relatórios fiscais.</p>
    </>}
  </main>
}
