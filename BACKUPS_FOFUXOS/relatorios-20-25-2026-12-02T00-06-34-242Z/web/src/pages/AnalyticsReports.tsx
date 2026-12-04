import { useEffect, useMemo, useState } from 'react'
import { BarChart3, CalendarDays, ChevronRight, Download, FileBarChart2, Filter, Printer, RefreshCw, Search, ShieldAlert, Wallet } from 'lucide-react'
import { getApiError } from '../services/management.service'
import { brl, localDate, paymentLabel, rangeForDates } from '../services/reports.service'
import { fetchAnalyticsReport, fetchReportOperators, reportGroups } from '../services/analytics-reports.service'
import type { AnalyticsReport, Cell, ReportColumn, ReportKind } from '../services/analytics-reports.service'
import '../styles/analytics-reports.css'

const dateNow = () => localDate(new Date())
const monthAgo = () => {
  const d = new Date()
  d.setDate(d.getDate() - 29)
  return localDate(d)
}

const paymentStatus: Record<string, string> = {
  CASH: 'Dinheiro', PIX: 'Pix', DEBIT_CARD: 'Cartão débito', CREDIT_CARD: 'Cartão crédito', OTHER: 'Outros',
  PREPARING: 'Em preparação', OUT_FOR_DELIVERY: 'Em rota', DELIVERED: 'Entregue', CANCELLED: 'Cancelada',
  WAITING: 'Aguardando', IN_PROGRESS: 'Em atendimento', READY: 'Pronto',
  COMPLETED: 'Concluído',
}

const formatValue = (value: Cell, column: ReportColumn) => {
  if (value === null || value === '') return '—'
  if (column.format === 'money') return brl(Number(value))
  if (column.format === 'percent') return `${Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
  if (column.format === 'date') {
    const text = String(value)
    if (!text) return '—'
    const d = new Date(text)
    return Number.isNaN(d.getTime()) ? text : d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  }
  if (column.format === 'quantity') return Number(value).toLocaleString('pt-BR', { maximumFractionDigits: 3 })
  if (column.format === 'number') return Number(value).toLocaleString('pt-BR')
  const text = String(value)
  return paymentStatus[text] ?? (column.key === 'payment' || column.key === 'methods'
    ? text.replace(/\b(?:CASH|PIX|DEBIT_CARD|CREDIT_CARD|OTHER)\b/g, (method) => paymentLabel(method))
    : text)
}

const safeCsvCell = (value: string) => {
  // Impede injeção de fórmula ao abrir exportações no Excel ou LibreOffice.
  const safe = /^[\s\t\r\n]*[=+@-]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

const exportCsv = (report: AnalyticsReport, from: string, to: string) => {
  const matrix = [report.columns.map((c) => c.label), ...report.rows.map((row) =>
    report.columns.map((col) => formatValue(row[col.key] ?? null, col)))]
  const csv = '\uFEFF' + matrix.map((line) => line.map((c) => safeCsvCell(String(c))).join(';')).join('\r\n') + '\r\n'
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `fofuxos-${report.kind}-${from}-a-${to}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function AnalyticsReports() {
  const [kind, setKind] = useState<ReportKind>('sales')
  const [start, setStart] = useState(monthAgo)
  const [end, setEnd] = useState(dateNow)
  const [terminal, setTerminal] = useState('')
  const [operatorId, setOperatorId] = useState('')
  const [operators, setOperators] = useState<{ id: string; name: string }[]>([])
  const [query, setQuery] = useState('')
  const [report, setReport] = useState<AnalyticsReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)

  const valid = Boolean(start && end && start <= end &&
    new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime() <= 366 * 86400000)
  const filterKey = `${start}|${end}|${terminal}|${operatorId}|${kind}|${revision}`

  useEffect(() => {
    let active = true
    if (!valid) { setError('Selecione um período válido de até 366 dias.'); setReport(null); return }
    setError('')
    setLoading(true)
    setReport(null)
    setPage(1)
    const params = { ...rangeForDates(start, end), terminal: terminal.trim() || undefined, operatorId: operatorId || undefined }
    fetchAnalyticsReport(kind, params)
      .then((value) => { if (active) setReport(value) })
      .catch((err) => { if (active) setError(getApiError(err)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
    // `filterKey` agrega os valores primitivos dos filtros; evita requests por objetos novos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, valid])

  useEffect(() => {
    let active = true
    fetchReportOperators()
      .then((value) => { if (active) setOperators(value) })
      .catch(() => { if (active) setOperators([]) })
    return () => { active = false }
  }, [])

  const rows = report?.rows ?? []
  const visibleRows = useMemo(() => rows.slice((page - 1) * pageSize, page * pageSize), [rows, page, pageSize])
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const chartRows = useMemo(() => {
    if (!report || report.rows.length < 1) return []
    const valueColumn = report.columns.find((c) => c.format === 'money')
    const labelColumn = report.columns.find((c) => !c.format || c.key === 'date')
    if (!valueColumn || !labelColumn || report.rows.length > 25 || report.rows.length < 2) return []
    return [...report.rows].map((row) => ({ name: String(row[labelColumn.key] ?? '—'), value: Number(row[valueColumn.key] ?? 0), label: valueColumn.label }))
      .filter((x) => x.value >= 0).sort((a, b) => b.value - a.value).slice(0, 8)
  }, [report])
  const chartMax = Math.max(1, ...chartRows.map((r) => r.value))

  return (
    <main className="fx-reports">
      <header className="fx-reports-head">
        <div>
          <span className="fx-reports-eyebrow">FOFUXOS GESTÃO / ANÁLISE DE RESULTADOS</span>
          <h1><FileBarChart2 size={28} /> Central de Relatórios</h1>
          <p>Consulte a operação do PDV Desktop em relatórios gerenciais, sem funções fiscais.</p>
        </div>
        <div className="fx-reports-head-flag"><ShieldAlert size={17} /> Somente consulta · sem vendas no Web</div>
      </header>

      <div className="fx-report-filters" aria-label="Filtros dos relatórios">
        <div className="fx-report-filter"><label htmlFor="rep-from"><CalendarDays size={15} /> Data inicial</label>
          <input id="rep-from" type="date" value={start} onChange={(event) => setStart(event.target.value)} /></div>
        <div className="fx-report-filter"><label htmlFor="rep-to">Data final</label>
          <input id="rep-to" type="date" value={end} onChange={(event) => setEnd(event.target.value)} /></div>
        <div className="fx-report-filter"><label htmlFor="rep-terminal">Caixa / Terminal</label>
          <input id="rep-terminal" value={terminal} onChange={(event) => setTerminal(event.target.value)} placeholder="Todos os caixas" maxLength={40} /></div>
        <div className="fx-report-filter"><label htmlFor="rep-operator">Operador</label>
          <select id="rep-operator" value={operatorId} onChange={(event) => setOperatorId(event.target.value)}>
            <option value="">Todos os operadores</option>
            {operators.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select></div>
        <button className="fx-report-refresh" type="button" onClick={() => setRevision((v) => v + 1)} disabled={loading} title="Atualizar dados">
          <RefreshCw size={18} className={loading ? 'fx-spin' : ''} /> Atualizar
        </button>
      </div>

      <div className="fx-reports-workspace">
        <aside className="fx-report-navigation" aria-label="Tipos de relatório">
          <div className="fx-report-navigation-search"><Search size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar relatório..." aria-label="Buscar relatório" /></div>
          {reportGroups.map((group) => {
            const matches = group.items.filter((item) => `${item.title} ${item.description}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))
            return matches.length ? <div className="fx-report-group" key={group.label}>
              <h2>{group.label}</h2>
              {matches.map((item) => <button key={item.kind} type="button" onClick={() => setKind(item.kind)} className={`fx-report-entry ${kind === item.kind ? 'active' : ''}`} aria-current={kind === item.kind ? 'page' : undefined}>
                <span>{item.title}<small>{item.description}</small></span><ChevronRight size={15} />
              </button>)}
            </div> : null
          })}
          <p className="fx-report-nav-note"><Wallet size={15} /> Os recebimentos e as vendas são registrados exclusivamente no Desktop.</p>
        </aside>

        <section className="fx-report-main fx-report-print">
          <div className="fx-report-titlebar">
            <div><span className="fx-report-overline"><BarChart3 size={16} /> RELATÓRIO GERENCIAL</span>
              <h2>{report?.title ?? reportGroups.flatMap((g) => g.items).find((x) => x.kind === kind)?.title}</h2>
              <p>{report?.description ?? 'Selecione um relatório para visualizar os resultados.'}</p></div>
            <div className="fx-report-actions">
              <button type="button" onClick={() => report && exportCsv(report, start, end)} disabled={!report || loading || !rows.length}><Download size={16} /> CSV</button>
              <button type="button" onClick={() => window.print()} disabled={!report || loading}><Printer size={16} /> Imprimir / PDF</button>
            </div>
          </div>
          <div className="fx-report-period"><Filter size={15} /> Período: {start.split('-').reverse().join('/')} até {end.split('-').reverse().join('/')} {terminal && ` · Caixa ${terminal.toUpperCase()}`}</div>

          {error && <div className="fx-report-alert" role="alert"><ShieldAlert size={18} /> {error}</div>}
          {loading && <div className="fx-report-loading" role="status"><RefreshCw size={22} className="fx-spin" /> Consultando os registros do sistema...</div>}

          {!loading && report && <>
            <div className="fx-report-kpis">{report.kpis.map((kpi) => <div className="fx-report-kpi" key={kpi.label}>
              <span>{kpi.label}</span><strong>{kpi.format === 'money' ? brl(kpi.value) : kpi.format === 'percent' ? `${kpi.value}%` : Number(kpi.value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</strong>
            </div>)}</div>

            {chartRows.length > 1 && <div className="fx-report-chart">
              <h3>Comparativo: {chartRows[0].label}</h3>
              {chartRows.map((x, index) => <div key={`${x.name}-${index}`} className="fx-report-bar-row">
                <span title={x.name}>{x.name}</span><div className="fx-report-bar-track"><div className="fx-report-bar" style={{ width: `${x.value / chartMax * 100}%` }} /></div>
                <strong>{brl(x.value)}</strong>
              </div>)}
            </div>}

            <div className="fx-report-table-wrap">
              <div className="fx-report-table-heading"><h3>Detalhamento</h3><span>{report.count.toLocaleString('pt-BR')} registros</span></div>
              {rows.length ? <div className="fx-report-scroller"><table>
                <thead><tr>{report.columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
                <tbody>{visibleRows.map((row, index) => <tr key={`${page}-${index}`}>
                  {report.columns.map((column) => <td key={column.key} title={String(row[column.key] ?? '')} className={column.format === 'money' || column.format === 'percent' || column.format === 'quantity' ? 'fx-report-numeric' : undefined}>
                    {formatValue(row[column.key] ?? null, column)}</td>)}
                </tr>)}</tbody>
              </table></div> : <div className="fx-report-empty">Não foram encontrados registros para este relatório e período.</div>}
              {rows.length > 0 && <div className="fx-report-pagination"><label>Linhas por página <select value={pageSize} onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1) }}>
                <option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option>
              </select></label><div><button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</button>
                <span>Página {page} de {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Próxima</button></div></div>}
            </div>
            {report.notes.length > 0 && <div className="fx-report-notes"><ShieldAlert size={18} /><div>{report.notes.map((note) => <p key={note}>{note}</p>)}</div></div>}
          </>}
        </section>
      </div>
    </main>
  )
}
