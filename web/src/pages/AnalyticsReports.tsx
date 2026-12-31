import ModalPortal from '../components/layout/ModalPortal'
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BarChart3, CalendarDays, Download, FileBarChart2, Filter, Printer, RefreshCw, Search, ShieldAlert, X } from 'lucide-react'
import { getApiError } from '../services/management.service'
import { brl, localDate, paymentLabel, rangeForDates, cashShiftLabel } from '../services/reports.service'
import { fetchAnalyticsReport, fetchReportOperators, reportGroups } from '../services/analytics-reports.service'
import type { AnalyticsReport, Cell, ReportColumn, ReportKind } from '../services/analytics-reports.service'
import type { CashShiftFilter } from '../types/reports'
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

const exportCsv = (report: AnalyticsReport, from: string, to: string, mode: 'synthetic' | 'analytic') => {
  const matrix = mode === 'synthetic'
    ? [['Indicador', 'Resultado'], ...report.kpis.map((kpi) => [kpi.label, kpi.format === 'money' ? brl(kpi.value) : kpi.format === 'percent' ? `${kpi.value}%` : kpi.value.toLocaleString('pt-BR')])]
    : [report.columns.map((c) => c.label), ...report.rows.map((row) =>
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

const allKinds = reportGroups.flatMap((group) => group.items.map((item) => item.kind))

type FiltersDraft = { start: string; end: string; terminal: string; operatorId: string; shift: CashShiftFilter }
type ReportView = 'synthetic' | 'analytic'

export default function AnalyticsReports() {
  const [searchParams] = useSearchParams()
  const requestedKind = searchParams.get('tipo') as ReportKind | null
  const kind: ReportKind = requestedKind && allKinds.includes(requestedKind) ? requestedKind : 'sales'
  const [start, setStart] = useState(monthAgo)
  const [end, setEnd] = useState(dateNow)
  const [terminal, setTerminal] = useState('')
  const [operatorId, setOperatorId] = useState('')
  const [shift, setShift] = useState<CashShiftFilter>('')
  const [draft, setDraft] = useState<FiltersDraft>({ start: monthAgo(), end: dateNow(), terminal: '', operatorId: '', shift: '' })
  const [view, setView] = useState<ReportView>('analytic')
  const [draftView, setDraftView] = useState<ReportView>('analytic')
  const [filterOpen, setFilterOpen] = useState(false)
  const [operators, setOperators] = useState<{ id: string; name: string }[]>([])
  const [report, setReport] = useState<AnalyticsReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [filterError, setFilterError] = useState('')
  const [revision, setRevision] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)

  const valid = Boolean(start && end && start <= end &&
    new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime() <= 366 * 86400000)
  const filterKey = `${start}|${end}|${terminal}|${operatorId}|${kind}|${kind==='cash'?shift:''}|${revision}`

  useEffect(() => {
    let active = true
    if (!valid) { setError('Selecione um período válido de até 366 dias.'); setReport(null); return }
    setError('')
    setLoading(true)
    setReport(null)
    setPage(1)
    const params = { ...rangeForDates(start, end), terminal: terminal.trim() || undefined, operatorId: operatorId || undefined, ...(kind==='cash' && shift ? {shift} : {}) }
    fetchAnalyticsReport(kind, params)
      .then((value) => { if (active) setReport(value) })
      .catch((err) => { if (active) setError(getApiError(err)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
    // filterKey agrega os filtros primitivos; evita novas requisições desnecessárias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, valid])

  useEffect(() => {
    let active = true
    fetchReportOperators()
      .then((value) => { if (active) setOperators(value) })
      .catch(() => { if (active) setOperators([]) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!filterOpen) return
    function onKeyDown(event: KeyboardEvent) { if (event.key === 'Escape') setFilterOpen(false) }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [filterOpen])

  function openFilters() {
    setDraft({ start, end, terminal, operatorId, shift })
    setDraftView(view)
    setFilterError('')
    setFilterOpen(true)
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const ms = new Date(`${draft.end}T00:00:00`).getTime() - new Date(`${draft.start}T00:00:00`).getTime()
    if (!draft.start || !draft.end || !Number.isFinite(ms) || ms < 0 || ms > 366 * 86400000) {
      setFilterError('Selecione um período válido de no máximo 366 dias.')
      return
    }
    setStart(draft.start)
    setEnd(draft.end)
    setTerminal(draft.terminal.trim())
    setOperatorId(draft.operatorId)
    if(kind==='cash')setShift(draft.shift)
    setView(draftView)
    setRevision((value) => value + 1)
    setFilterOpen(false)
  }

  const rows = report?.rows ?? []
  const visibleRows = useMemo(() => rows.slice((page - 1) * pageSize, page * pageSize), [rows, page, pageSize])
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize))
  const reportOption = reportGroups.flatMap((g) => g.items).find((entry) => entry.kind === kind)
  const chartRows = useMemo(() => {
    if (!report || report.rows.length < 2 || report.rows.length > 25) return []
    const valueColumn = report.columns.find((c) => c.format === 'money')
    const labelColumn = report.columns.find((c) => !c.format || c.key === 'date')
    if (!valueColumn || !labelColumn) return []
    return report.rows.map((row) => ({ name: String(row[labelColumn.key] ?? '—'), value: Number(row[valueColumn.key] ?? 0), label: valueColumn.label }))
      .filter((x) => x.value >= 0).sort((a, b) => b.value - a.value).slice(0, 8)
  }, [report])
  const chartMax = Math.max(1, ...chartRows.map((row) => row.value))

  return (
    <main className="fx-reports fx-reports-sidebar-layout">
      <header className="fx-reports-head">
        <div>
          <span className="fx-reports-eyebrow">FOFUXOS GESTÃO / RELATÓRIOS GERENCIAIS</span>
          <h1><FileBarChart2 size={27} /> {reportOption?.title ?? 'Relatórios'}</h1>
          <p>{reportOption?.description ?? 'Consulte os registros reais do PDV Desktop.'}</p>
        </div>
      </header>

      <div className="fx-report-video-toolbar">
        <button type="button" className="fx-report-search-button" onClick={openFilters}><Search size={17} /> Pesquisar</button>
        <div className="fx-report-video-period"><CalendarDays size={15} /> {start.split('-').reverse().join('/')} a {end.split('-').reverse().join('/')}
          {terminal ? ` · Caixa ${terminal.toUpperCase()}` : ' · Todos os caixas'}{kind==='cash' ? ` · ${shift ? cashShiftLabel(shift) : 'Todos os turnos'}` : ''}</div>
        <div className="fx-report-actions">
          <button type="button" onClick={() => report && exportCsv(report, start, end, view)} disabled={!report || loading || !rows.length}><Download size={16}/> Exportar CSV</button>
          <button type="button" onClick={() => window.print()} disabled={!report || loading}><Printer size={16}/> Imprimir / PDF</button>
        </div>
      </div>

      <section className="fx-report-main fx-report-print">
        <div className="fx-report-titlebar">
          <div>
            <span className="fx-report-overline"><BarChart3 size={15}/> {view === 'synthetic' ? 'RELATÓRIO SINTÉTICO' : 'RELATÓRIO ANALÍTICO'}</span>
            <h2>{report?.title ?? reportOption?.title}</h2>
            <p>{report?.description ?? 'Selecione o relatório na barra lateral e pesquise para filtrar.'}</p>
          </div>
          <button className="fx-report-refresh" type="button" onClick={() => setRevision((value) => value + 1)} disabled={loading} title="Recarregar relatório">
            <RefreshCw size={16} className={loading ? 'fx-spin' : ''} /> Atualizar
          </button>
        </div>
        <div className="fx-report-period"><Filter size={15}/> Consulta somente de leitura · Período: {start.split('-').reverse().join('/')} a {end.split('-').reverse().join('/')}{kind==='cash' ? ` · Turno: ${shift?cashShiftLabel(shift):'Todos'}` : ''}</div>

        {error && <div className="fx-report-alert" role="alert"><ShieldAlert size={18} /> {error}</div>}
        {loading && <div className="fx-report-loading" role="status"><RefreshCw size={21} className="fx-spin"/> Consultando registros...</div>}

        {!loading && report && <>
          <div className="fx-report-kpis">{report.kpis.map((kpi) => <div className="fx-report-kpi" key={kpi.label}>
            <span>{kpi.label}</span><strong>{kpi.format === 'money' ? brl(kpi.value) : kpi.format === 'percent' ? `${kpi.value}%` : Number(kpi.value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</strong>
          </div>)}</div>

          {view === 'synthetic' ? (
            <div className="fx-report-table-wrap">
              <div className="fx-report-table-heading"><h3>Resumo sintético</h3><span>{report.count.toLocaleString('pt-BR')} registros na consulta</span></div>
              <div className="fx-report-scroller"><table className="fx-report-summary-table">
                <thead><tr><th scope="col">Indicador</th><th scope="col">Resultado</th></tr></thead>
                <tbody>{report.kpis.map((kpi) => <tr key={kpi.label}><td>{kpi.label}</td><td className="fx-report-numeric">{kpi.format === 'money' ? brl(kpi.value) : kpi.format === 'percent' ? `${kpi.value}%` : Number(kpi.value).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td></tr>)}</tbody>
              </table></div>
              <p className="fx-report-synthetic-hint">Para consultar cada registro, abra Pesquisar e escolha Analítico.</p>
            </div>
          ) : <>
            {chartRows.length > 1 && <div className="fx-report-chart">
              <h3>Comparativo: {chartRows[0].label}</h3>
              {chartRows.map((row, index) => <div key={`${row.name}-${index}`} className="fx-report-bar-row">
                <span title={row.name}>{row.name}</span><div className="fx-report-bar-track"><div className="fx-report-bar" style={{ width: `${row.value / chartMax * 100}%` }}/></div><strong>{brl(row.value)}</strong>
              </div>)}
            </div>}
            <div className="fx-report-table-wrap">
              <div className="fx-report-table-heading"><h3>Registros do relatório</h3><span>{report.count.toLocaleString('pt-BR')} registros</span></div>
              {rows.length ? <div className="fx-report-scroller"><table>
                <thead><tr>{report.columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
                <tbody>{visibleRows.map((row, index) => <tr key={`${page}-${index}`}>
                  {report.columns.map((column) => <td key={column.key} title={String(row[column.key] ?? '')}
                    className={column.format === 'money' || column.format === 'percent' || column.format === 'quantity' ? 'fx-report-numeric' : undefined}>{formatValue(row[column.key] ?? null, column)}</td>)}
                </tr>)}</tbody>
              </table></div> : <div className="fx-report-empty">Nenhum registro encontrado para o período selecionado.</div>}
              {rows.length > 0 && <div className="fx-report-pagination">
                <label>Linhas por página <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1) }}>
                  <option value={10}>10</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option>
                </select></label>
                <div><button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</button>
                  <span>Página {page} de {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Próxima</button></div>
              </div>}
            </div>
          </>}
          {report.notes.length > 0 && <div className="fx-report-notes"><ShieldAlert size={18}/><div>{report.notes.map((note) => <p key={note}>{note}</p>)}</div></div>}
        </>}
      </section>

      {filterOpen && <ModalPortal scope="fx-reports fx-reports-sidebar-layout"><div className="fx-report-filter-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFilterOpen(false) }}>
        <form className="fx-report-filter-dialog" role="dialog" aria-modal="true" aria-labelledby="fx-report-filter-title" onSubmit={applyFilters}>
          <div className="fx-report-dialog-header"><h2 id="fx-report-filter-title"><Filter size={19}/> Filtro — {reportOption?.title}</h2>
            <button type="button" aria-label="Fechar filtros" onClick={() => setFilterOpen(false)}><X size={19}/></button>
          </div>
          <div className="fx-report-dialog-body">
            <fieldset className="fx-report-view-fieldset"><legend>Tipo de relatório</legend>
              <label><input type="radio" checked={draftView === 'synthetic'} onChange={() => setDraftView('synthetic')}/> Sintético (resumo)</label>
              <label><input type="radio" checked={draftView === 'analytic'} onChange={() => setDraftView('analytic')}/> Analítico (registros)</label>
            </fieldset>
            <div className="fx-report-dialog-grid">
              <div className="fx-report-filter"><label htmlFor="rep-from">Data inicial</label><input id="rep-from" type="date" required value={draft.start} onChange={(event) => setDraft((prev) => ({...prev,start:event.target.value}))}/></div>
              <div className="fx-report-filter"><label htmlFor="rep-to">Data final</label><input id="rep-to" type="date" required value={draft.end} onChange={(event) => setDraft((prev) => ({...prev,end:event.target.value}))}/></div>
              <div className="fx-report-filter"><label htmlFor="rep-terminal">Caixa / terminal</label><input id="rep-terminal" value={draft.terminal} onChange={(event) => setDraft((prev) => ({...prev,terminal:event.target.value}))} placeholder="Todos os caixas" maxLength={40}/></div>
              <div className="fx-report-filter"><label htmlFor="rep-operator">Operador</label><select id="rep-operator" value={draft.operatorId} onChange={(event) => setDraft((prev) => ({...prev,operatorId:event.target.value}))}>
                <option value="">Todos os operadores</option>{operators.map((operator) => <option key={operator.id} value={operator.id}>{operator.name}</option>)}
              </select></div>
              {kind==='cash'&&<div className="fx-report-filter"><label htmlFor="rep-shift">Turno do caixa</label><select id="rep-shift" value={draft.shift} onChange={event=>setDraft(prev=>({...prev,shift:event.target.value as CashShiftFilter}))}><option value="">Todos os turnos</option><option value="MORNING">Manhã</option><option value="AFTERNOON">Tarde</option><option value="UNSPECIFIED">Não informado (caixas antigos)</option></select></div>}
            </div>
            {filterError && <div className="fx-report-dialog-error" role="alert">{filterError}</div>}
            <p className="fx-report-dialog-tip">Os filtros usam vendas e movimentações reais registradas no PDV Desktop. Não há consultas fiscais.</p>
          </div>
          <div className="fx-report-dialog-footer">
            <button type="button" onClick={() => { setDraft({start:monthAgo(),end:dateNow(),terminal:'',operatorId:'',shift:''});setDraftView('analytic');setFilterError('') }}>Limpar filtros</button>
            <button type="submit" className="fx-report-search-button"><Search size={17}/> Pesquisar</button>
          </div>
        </form>
      </div></ModalPortal>}
    </main>
  )
}
