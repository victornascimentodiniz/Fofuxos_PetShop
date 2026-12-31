import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Droplets, ClipboardCheck, RefreshCw, AlertTriangle, Save, PackagePlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { getApiError } from '../services/management.service'
import '../styles/supplies-21.css'

type Rule = { id:string; species:string; size:string; quantityMl:string; active:boolean }
type Supply = { id:string; name:string; active:boolean; unit:'L'|'ML'|'UN'; stock:string; stockMl:string|null; packageVolumeMl:string|null; costPerUnit:string; costPerMl:string|null; rules:Rule[] }
type Report = { baths:number; products:{ productId:string; name:string; estimatedMl:string; physicalDifferenceMl:string; netUsedMl:string; consumedCost:string; purchasedCost:string; currentMl:string; automaticCount:number; manualCount:number; countChecks:number }[] }
const monthStart=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`}
const currentDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const brl=(value:string|number)=>Number(value).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const ml=(value:string|number)=>Number(value).toLocaleString('pt-BR',{maximumFractionDigits:3})+' ml'

export default function Supplies() {
  const [items,setItems]=useState<Supply[]>([])
  const [report,setReport]=useState<Report|null>(null)
  const [productId,setProductId]=useState('')
  const [species,setSpecies]=useState('DOG')
  const [size,setSize]=useState('SMALL')
  const [quantity,setQuantity]=useState('20')
  const [physical,setPhysical]=useState('0')
  const [reason,setReason]=useState('Conferencia de galao / estoque fisico')
  const [start,setStart]=useState(monthStart)
  const [end,setEnd]=useState(currentDate)
  const [loading,setLoading]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const liquidItems=items.filter(i=>i.unit==='L'||i.unit==='ML')
  const unitItems=items.filter(i=>i.unit==='UN')
  const selected=liquidItems.find(i=>i.id===productId)
  const refresh=useCallback(async()=>{
    setLoading(true)
    try {
      const [a,b]=await Promise.all([
        api.get<Supply[]>('/supplies'),
        api.get<Report>('/supplies/report',{params:{start,end}})
      ])
      setItems(a.data);setReport(b.data)
      const liquids=a.data.filter(p=>p.unit==='L'||p.unit==='ML')
      setProductId(previous=>liquids.some(p=>p.id===previous)?previous:liquids[0]?.id??'')
    } catch(e) {setError(getApiError(e))}
    finally{setLoading(false)}
  },[start,end])
  useEffect(()=>{void refresh()},[refresh])
  useEffect(()=>{
    const match=selected?.rules.find(r=>r.species===species&&r.size===size)
    setQuantity(match?.quantityMl??'20')
  },[productId,species,size,items])
  async function saveRule(event:FormEvent){
    event.preventDefault();if(!selected)return
    setBusy(true);setError('');setNotice('')
    try{
      await api.post('/supplies/rules',{productId,species,size,quantityMl:quantity.replace(',','.'),active:true})
      setNotice('Regra salva. Será aplicada nos próximos banhos finalizados.')
      await refresh()
    }catch(e){setError(getApiError(e))}finally{setBusy(false)}
  }
  async function countPhysical(event:FormEvent){
    event.preventDefault();if(!selected)return
    if(!window.confirm(`Conferir TODO o estoque de ${selected.name}? O saldo calculado será ajustado para ${physical} ml. As baixas anteriores não serão repetidas.`))return
    setBusy(true);setError('');setNotice('')
    try{
      const res=await api.post<{differenceMl:string}>('/supplies/count',{productId,countedMl:physical.replace(',','.'),reason})
      setNotice(`Conferência salva. Diferença ajustada: ${ml(res.data.differenceMl)}.`)
      await refresh()
    }catch(e){setError(getApiError(e))}finally{setBusy(false)}
  }
  return <main className="s21">
    <header className="s21-head">
      <div><p className="s21-eyebrow">ESTOQUE E COMPRAS / BANHO E TOSA</p><h1><Droplets size={30}/> Controle de Insumos</h1>
      <p>Controle de líquidos por banho e acompanhamento dos demais insumos de uso interno.</p></div>
      <button className="s21-button ghost" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={16}/> Atualizar</button>
    </header>
    {error&&<div className="s21-alert" role="alert"><AlertTriangle size={17}/>{error}</div>}
    {notice&&<div className="s21-notice" role="status">{notice}</div>}
    <section className="s21-cards">
      <article><span>Banhos no período</span><strong>{report?.baths??'—'}</strong></article>
      <article><span>Custo dos líquidos consumidos</span><strong>{brl((report?.products??[]).reduce((n,p)=>n+Number(p.consumedCost),0))}</strong></article>
      <article><span>Compras/entradas de líquidos</span><strong>{brl((report?.products??[]).reduce((n,p)=>n+Number(p.purchasedCost),0))}</strong></article>
    </section>
    <div className="s21-grid">
      <section className="s21-panel">
        <h2><Droplets size={21}/> Padrões de consumo automático</h2>
        <p>Quando um banho passar de Em andamento para Pronto, a API desconta o volume configurado para a espécie e porte do pet. Consumos manuais anteriores são abatidos.</p>
        {!liquidItems.length?<div className="s21-empty">Nenhum insumo líquido cadastrado. <Link to="/produtos">Cadastre em Produtos</Link> escolhendo “Insumo interno”.</div>:<form onSubmit={e=>void saveRule(e)}>
          <label>Produto<select value={productId} onChange={e=>setProductId(e.target.value)}>{liquidItems.map(p=><option value={p.id} key={p.id}>{p.name}{!p.active?' (inativo)':''}</option>)}</select></label>
          <div className="s21-two">
            <label>Espécie<select value={species} onChange={e=>setSpecies(e.target.value)}><option value="DOG">Cão</option><option value="CAT">Gato</option></select></label>
            <label>Porte<select value={size} onChange={e=>setSize(e.target.value)}><option value="SMALL">Pequeno</option><option value="MEDIUM">Médio</option><option value="LARGE">Grande</option><option value="GIANT">Gigante</option></select></label>
          </div>
          <label>Quantidade concentrada por banho (ml)<input value={quantity} inputMode="decimal" onChange={e=>setQuantity(e.target.value)} required/></label>
          <button className="s21-button primary" type="submit" disabled={busy||!selected?.active}><Save size={17}/> Salvar consumo padrão</button>
        </form>}
      </section>
      <section className="s21-panel">
        <h2><ClipboardCheck size={21}/> Conferência do galão</h2>
        <p>Informe o volume total que realmente restou do produto. O sistema ajusta <b>somente a diferença</b> em relação ao saldo estimado.</p>
        {selected?<form onSubmit={e=>void countPhysical(e)}>
          <div className="s21-current"><span>Saldo calculado de {selected.name}</span><strong>{ml(selected.stockMl??'0')}</strong></div>
          <label>Total contado em todos os galões/embalagens (ml)<input value={physical} inputMode="decimal" onChange={e=>setPhysical(e.target.value)} required/></label>
          <label>Motivo da conferência<input value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={200} required/></label>
          <button type="submit" className="s21-button secondary" disabled={busy}><ClipboardCheck size={17}/> Registrar conferência</button>
          <small>Se houver dois galões, conte o líquido restante nos dois. Não marque zero só porque um dos galões acabou.</small>
        </form>:<div className="s21-empty">Cadastre um insumo para realizar conferências.</div>}
      </section>
    </div>
    <section className="s21-panel">
      <h2><PackagePlus size={21}/> Insumos por unidade (UN)</h2>
      <p>Acessórios e outros itens internos não são vendidos nem descontados automaticamente por volume. Registre entradas, saídas e ajustes em <Link to="/estoque">Estoque</Link> e compras em <Link to="/compras">Compras</Link>.</p>
      {!unitItems.length?<div className="s21-empty">Nenhum insumo por unidade cadastrado.</div>:<div className="s21-scroll"><table><thead><tr><th>Insumo</th><th>Saldo atual</th><th>Custo por unidade</th><th>Situação</th></tr></thead><tbody>{unitItems.map(p=><tr key={p.id}><td><b>{p.name}</b></td><td>{Number(p.stock).toLocaleString('pt-BR',{maximumFractionDigits:0})} UN</td><td>{brl(p.costPerUnit)}</td><td>{p.active?'Ativo':'Inativo'}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="s21-panel">
      <div className="s21-report-head"><div><h2><PackagePlus size={21}/> Fechamento de consumo de líquidos</h2><p>“Comprado” é diferente de “consumido”. Diferenças físicas ajustam somente o custo interno.</p></div>
        <div className="s21-period"><label>De<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Até<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></div>
      </div>
      <div className="s21-scroll"><table><thead><tr><th>Insumo</th><th>Baixa por banhos</th><th>Ajuste físico</th><th>Consumo líquido</th><th>Custo consumido</th><th>Compras/entradas</th><th>Saldo atual</th></tr></thead>
      <tbody>{report?.products.map(p=><tr key={p.productId}><td><b>{p.name}</b><small>{p.automaticCount} automáticas · {p.manualCount} manuais · {p.countChecks} conferências</small></td><td>{ml(p.estimatedMl)}</td><td>{ml(p.physicalDifferenceMl)}</td><td>{ml(p.netUsedMl)}</td><td><b>{brl(p.consumedCost)}</b></td><td>{brl(p.purchasedCost)}</td><td>{ml(p.currentMl)}</td></tr>)}</tbody></table>
      </div>
      <p className="s21-footnote">Para entradas por compra, use <Link to="/compras">Compras</Link> ou <Link to="/estoque">Estoque</Link>. Produto em litros: galão de 5 L = entrada de 5,000 L; o custo unitário corresponde a 1 L.</p>
    </section>
  </main>
}
