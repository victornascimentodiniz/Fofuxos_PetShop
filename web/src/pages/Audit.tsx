import ModalPortal from '../components/layout/ModalPortal'
import { useCallback, useEffect, useState } from 'react'
import {
  Activity, ArrowDownToLine, CalendarDays, ChevronLeft, ChevronRight,
  CircleAlert, Clock3, Eye, FilterX, History, RefreshCw, Search, ShieldCheck, UserRound, X,
} from 'lucide-react'
import api from '../services/api'
import { getApiError } from '../services/management.service'
import { usePermissions } from '../hooks/usePermissions'
import '../styles/audit.css'

type Person = { id: string; name: string; username: string }
type AuditLog = {
  id: string; userId: string | null; action: string; description: string;
  entity: string | null; entityId: string | null; ipAddress: string | null;
  createdAt: string; user: Person | null
}
type Listing = { data: AuditLog[]; pagination: { page: number; limit: number; total: number; totalPages: number } }
type Option = { value: string; count: number }
type Options = { actions: Option[]; entities: Option[]; users: Person[] }
type Summary = { total: number; mostCommon: { action: string; count: number }[]; lastActivityAt: string | null }
type Filters = { from: string; to: string; userId: string; action: string; entity: string; search: string }

const dateString = (date: Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
const initialFilters = (): Filters => ({ from: dateString(new Date(Date.now()-29*86400000)), to: dateString(new Date()), userId: '', action: '', entity: '', search: '' })
const dateTime = (value: string) => new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })
const labelAction = (code: string) => {
  const labels: Record<string,string> = {
    CUSTOMER_CREATE:'Cliente cadastrado', CUSTOMER_UPDATE:'Cliente atualizado', PET_CREATE:'Pet cadastrado', PET_UPDATE:'Pet atualizado',
    SETTINGS_UPDATE:'Configurações alteradas', ATTENDANCE_GROUP_CREATE:'Grupo criado', ATTENDANCE_GROUP_UPDATE:'Grupo atualizado',
    PURCHASE_CREATE:'Compra registrada', PURCHASE_RECEIVE:'Recebimento de mercadoria',
    FINANCE_CREATE:'Conta registrada', FINANCE_SETTLE:'Baixa financeira', FINANCE_CANCEL:'Conta cancelada',
    FINANCE_PURCHASE_LINK:'Conta vinculada a compra',
  }
  return labels[code] ?? code.replace(/_/g,' ').toLowerCase().replace(/^./,letter=>letter.toUpperCase())
}
const section = (event: AuditLog) => {
  const e = (event.entity ?? '').toLowerCase()
  const a = event.action.toLowerCase()
  if (e.includes('financ') || a.includes('finance')) return 'finance'
  if (e.includes('purchase') || a.includes('purchase')) return 'purchase'
  if (e.includes('stock') || a.includes('stock') || a.includes('fraction')) return 'stock'
  if (e.includes('sale') || e.includes('cash') || a.includes('sale') || a.includes('cash')) return 'sale'
  if (a.includes('auth') || a.includes('login') || a.includes('password') || a.includes('user') || a.includes('profile')) return 'access'
  if (a.includes('cancel') || a.includes('delete') || a.includes('reverse')) return 'risk'
  return 'catalog'
}

export default function Audit() {
  const { hasPermission } = usePermissions()
  const [filters,setFilters] = useState<Filters>(initialFilters)
  const [applied,setApplied] = useState<Filters>(initialFilters)
  const [page,setPage] = useState(1)
  const [revision,setRevision] = useState(0)
  const [list,setList] = useState<Listing | null>(null)
  const [options,setOptions] = useState<Options>({ actions: [], entities: [], users: [] })
  const [summary,setSummary] = useState<Summary | null>(null)
  const [selected,setSelected] = useState<AuditLog | null>(null)
  const [loading,setLoading] = useState(true)
  const [exporting,setExporting] = useState(false)
  const [error,setError] = useState('')

  const params = useCallback((f:Filters,extra:Record<string,string>={}) => Object.fromEntries(
    [...Object.entries(f),...Object.entries(extra)].filter(([,value])=>value.trim()!==''),
  ),[])

  useEffect(()=>{
    let active=true
    api.get<Options>('/audit/options').then(r=>{if(active)setOptions(r.data)}).catch(e=>{if(active)setError(getApiError(e))})
    return ()=>{active=false}
  },[revision])

  useEffect(()=>{
    let active=true
    setLoading(true);setError('')
    Promise.all([
      api.get<Listing>('/audit',{params:params(applied,{page:String(page),limit:'25'})}),
      api.get<Summary>('/audit/summary',{params:params(applied)}),
    ]).then(([r,s])=>{if(active){setList(r.data);setSummary(s.data)}})
      .catch(e=>{if(active)setError(getApiError(e))})
      .finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[applied,page,revision,params])

  function apply(){setPage(1);setApplied({...filters})}
  function clear(){const blank:Filters={from:'',to:'',userId:'',action:'',entity:'',search:''};setFilters(blank);setApplied(blank);setPage(1)}
  async function download(){
    if(!hasPermission('audit.export'))return
    setExporting(true);setError('')
    try{
      const response=await api.get<Blob>('/audit/export.csv',{params:params(applied),responseType:'blob'})
      const url=URL.createObjectURL(response.data)
      const anchor=document.createElement('a');anchor.href=url;anchor.download=`auditoria-fofuxos-${dateString(new Date())}.csv`
      document.body.appendChild(anchor);anchor.click();anchor.remove()
      window.setTimeout(()=>URL.revokeObjectURL(url),1000)
    }catch(e){
      const data=(e as {response?:{data?:unknown}})?.response?.data
      if(data instanceof Blob){try{const j=JSON.parse(await data.text());setError(Array.isArray(j.message)?j.message.join('; '):j.message??'Falha na exportação.')}catch{setError('Falha na exportação.')}}
      else setError(getApiError(e))
    }finally{setExporting(false)}
  }
  const totalPages=list?.pagination.totalPages??0
  const fields: {title:string;value:string|undefined}[] = selected ? [
    {title:'Identificador do evento',value:selected.id},
    {title:'Usuário',value:selected.user?`${selected.user.name} (${selected.user.username})`:'Sistema / não identificado'},
    {title:'Ação técnica',value:selected.action},{title:'Entidade',value:selected.entity??undefined},
    {title:'ID do registro',value:selected.entityId??undefined},{title:'Endereço IP',value:selected.ipAddress??undefined},
  ] : []

  return <div className="audit-page space-y-6">
    <header className="audit-heading">
      <div><p className="audit-eyebrow"><ShieldCheck size={15}/> SEGURANÇA E CONTROLE</p><h1>Auditoria do sistema</h1>
        <p>Acompanhe os registros de operações do Fofuxos, com responsáveis, datas e rastreabilidade.</p></div>
      <div className="audit-actions"><button type="button" className="audit-btn" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17}/> Atualizar</button>
        {hasPermission('audit.export')&&<button type="button" className="audit-btn audit-btn-primary" disabled={exporting} onClick={()=>void download()}><ArrowDownToLine size={17}/>{exporting?'Exportando...':'Exportar CSV'}</button>}</div>
    </header>

    <section className="audit-metrics">
      <div className="audit-stat audit-stat-purple"><span><History size={22}/></span><small>Registros encontrados</small><strong>{(summary?.total??0).toLocaleString('pt-BR')}</strong><p>Conforme os filtros selecionados</p></div>
      <div className="audit-stat audit-stat-teal"><span><Activity size={22}/></span><small>Ação mais frequente</small><strong className="audit-long-value">{summary?.mostCommon[0]?labelAction(summary.mostCommon[0].action):'—'}</strong><p>{summary?.mostCommon[0]?.count??0} ocorrência(s)</p></div>
      <div className="audit-stat audit-stat-blue"><span><Clock3 size={22}/></span><small>Última atividade</small><strong className="audit-long-value">{summary?.lastActivityAt?dateTime(summary.lastActivityAt):'—'}</strong><p>Data e hora do registro</p></div>
    </section>

    <section className="audit-panel audit-filters"><div className="audit-section-heading"><div><h2>Buscar atividades</h2><p>Combine os filtros para encontrar uma operação específica.</p></div><Search size={21}/></div>
      <form onSubmit={e=>{e.preventDefault();apply()}}>
        <label className="audit-wide">Descrição ou ação<input value={filters.search} maxLength={120} placeholder="Ex.: produto, compra, login, pagamento..." onChange={e=>setFilters(v=>({...v,search:e.target.value}))}/></label>
        <label><CalendarDays size={14}/> De<input type="date" value={filters.from} onChange={e=>setFilters(v=>({...v,from:e.target.value}))}/></label>
        <label><CalendarDays size={14}/> Até<input type="date" value={filters.to} onChange={e=>setFilters(v=>({...v,to:e.target.value}))}/></label>
        <label>Funcionário<select value={filters.userId} onChange={e=>setFilters(v=>({...v,userId:e.target.value}))}><option value="">Todos os funcionários</option>{options.users.map(u=><option key={u.id} value={u.id}>{u.name} ({u.username})</option>)}</select></label>
        <label>Tipo de operação<select value={filters.action} onChange={e=>setFilters(v=>({...v,action:e.target.value}))}><option value="">Todas as ações</option>{options.actions.map(x=><option key={x.value} value={x.value}>{labelAction(x.value)} ({x.count})</option>)}</select></label>
        <label>Registro / Módulo<select value={filters.entity} onChange={e=>setFilters(v=>({...v,entity:e.target.value}))}><option value="">Todos os módulos</option>{options.entities.map(x=><option key={x.value} value={x.value}>{x.value} ({x.count})</option>)}</select></label>
        <div className="audit-filter-buttons"><button type="button" className="audit-btn" onClick={clear}><FilterX size={16}/> Limpar</button><button type="submit" className="audit-btn audit-btn-primary"><Search size={16}/> Filtrar</button></div>
      </form>
    </section>

    <section className="audit-panel audit-results"><div className="audit-section-heading"><div><h2>Histórico de atividades</h2><p>Os registros são somente para consulta e não podem ser editados nesta tela.</p></div><span className="audit-counter">{list?.pagination.total??0} registros</span></div>
      {error&&<div role="alert" className="audit-error"><CircleAlert size={18}/>{error}</div>}
      {loading?<div className="audit-empty"><RefreshCw size={24} className="animate-spin"/><p>Carregando atividades...</p></div>:
      <div className="audit-table-scroll"><table><thead><tr><th>Data / hora</th><th>Atividade</th><th>Responsável</th><th>Módulo</th><th>Detalhes</th></tr></thead>
        <tbody>{list?.data.map(item=><tr key={item.id}>
          <td className="audit-date">{dateTime(item.createdAt)}</td>
          <td><div className="audit-event"><span className={`audit-event-dot audit-dot-${section(item)}`}/><div><strong>{labelAction(item.action)}</strong><small title={item.description}>{item.description}</small></div></div></td>
          <td><div className="audit-user"><UserRound size={15}/><span>{item.user?.name??'Sistema / não identificado'}</span></div></td>
          <td><span className={`audit-tag audit-tag-${section(item)}`}>{item.entity??'Sistema'}</span></td>
          <td><button type="button" className="audit-detail-btn" onClick={()=>setSelected(item)}><Eye size={16}/> Ver</button></td>
        </tr>)}
          {!list?.data.length&&<tr><td colSpan={5}><div className="audit-empty"><History size={30}/><strong>Nenhuma atividade encontrada</strong><p>Ajuste os filtros ou amplie o período da pesquisa.</p></div></td></tr>}
        </tbody></table></div>}
      <footer className="audit-pagination"><span>Página {page} de {Math.max(1,totalPages)} · 25 registros por página</span><div><button type="button" disabled={page<=1||loading} onClick={()=>setPage(v=>v-1)}><ChevronLeft size={17}/> Anterior</button><button type="button" disabled={page>=totalPages||loading} onClick={()=>setPage(v=>v+1)}>Próxima <ChevronRight size={17}/></button></div></footer>
    </section>
    {selected&&<ModalPortal scope="audit-page"><div className="audit-overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelected(null)}}><section role="dialog" aria-modal="true" aria-label="Detalhes da auditoria" className="audit-dialog">
      <header><div><p className="audit-eyebrow"><ShieldCheck size={14}/> REGISTRO DE AUDITORIA</p><h2>Detalhes da atividade</h2></div><button type="button" aria-label="Fechar" onClick={()=>setSelected(null)}><X size={20}/></button></header>
      <div className="audit-dialog-content"><span className={`audit-tag audit-tag-${section(selected)}`}>{labelAction(selected.action)}</span><h3>{selected.description}</h3><p className="audit-dialog-date"><Clock3 size={15}/>{dateTime(selected.createdAt)}</p>
        <dl>{fields.map(field=><div key={field.title}><dt>{field.title}</dt><dd>{field.value??'Não informado'}</dd></div>)}</dl><p className="audit-footnote">Este histórico mostra somente os dados gravados pela aplicação no momento da operação. Não é uma trilha de alterações de cada campo.</p></div>
      <footer><button type="button" className="audit-btn audit-btn-primary" onClick={()=>setSelected(null)}>Fechar detalhes</button></footer>
    </section></div></ModalPortal>}
  </div>
}
