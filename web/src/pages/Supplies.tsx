import { balanceLabel, hasPackaging, packageQuantityToStock, volumeMl } from '../utils/supply-packages'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Droplets, ClipboardCheck, RefreshCw, AlertTriangle, Save, PackagePlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { getApiError } from '../services/management.service'
import '../styles/supplies-21.css'

type Rule = { id:string; species:string; size:string; quantityMl:string; active:boolean }
type Supply = { id:string; name:string; active:boolean; unit:'L'|'ML'|'UN'; stock:string; stockMl:string|null; packageVolumeMl:string|null; costPerUnit:string; costPerMl:string|null; rules:Rule[] }
type Report = { baths:number; unitProducts?:{productId:string;purchasedCost:string;usedCost:string}[]; products:{ productId:string; name:string; estimatedMl:string; physicalDifferenceMl:string; netUsedMl:string; consumedCost:string; purchasedCost:string; adjustmentCost:string; manualEntryCost:string; currentMl:string; automaticCount:number; manualCount:number; countChecks:number }[] }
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
  const [openedMl,setOpenedMl]=useState('0')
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
  const packed=selected&&hasPackaging(selected)
  const physicalBase=packed?packageQuantityToStock(physical,openedMl,selected!):null
  const physicalMl=packed?(physicalBase===null?null:volumeMl(physicalBase,selected!.unit).toFixed(3)):physical.replace(',','.')
  useEffect(()=>{setPhysical('0');setOpenedMl('0')},[productId])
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
    if(physicalMl===null){setError('Informe embalagens inteiras e o conteúdo restante válido.');return}
    if(!window.confirm(`Conferir TODO o estoque de ${selected.name}? O saldo calculado será ajustado para ${physicalMl} mL. As baixas anteriores não serão repetidas.`))return
    setBusy(true);setError('');setNotice('')
    try{
      const res=await api.post<{differenceMl:string}>('/supplies/count',{productId,countedMl:physicalMl,reason})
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
      <article><span>Compras recebidas de líquidos</span><strong>{brl((report?.products??[]).reduce((n,p)=>n+Number(p.purchasedCost),0))}</strong></article>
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
        <p>Conte as embalagens cheias e some o líquido que resta nas abertas. O sistema ajusta <b>somente a diferença</b>.</p>
        {selected?<form onSubmit={e=>void countPhysical(e)}>
          <div className="s21-current"><span>Saldo calculado de {selected.name}</span><strong>{balanceLabel(selected.stock,selected)} · {ml(selected.stockMl??'0')}</strong></div>
          <label>{packed?'Quantidade de embalagens cheias':'Total contado (mL)'}<input value={physical} inputMode={packed?'numeric':'decimal'} onChange={e=>setPhysical(e.target.value)} required/></label>
          {packed&&<><label>Restante em todas as embalagens abertas (mL)<input value={openedMl} inputMode="decimal" onChange={e=>setOpenedMl(e.target.value)}/></label><div className="s21-current"><span>Volume total contado</span><strong>{physicalMl===null?'—':ml(physicalMl)}</strong></div></>}
          <label>Motivo da conferência<input value={reason} onChange={e=>setReason(e.target.value)} minLength={5} maxLength={200} required/></label>
          <button type="submit" className="s21-button secondary" disabled={busy}><ClipboardCheck size={17}/> Registrar conferência</button>
          <small>Não inclua um galão aberto na quantidade de embalagens cheias; informe somente o volume restante no campo de mL.</small>
        </form>:<div className="s21-empty">Cadastre um insumo para realizar conferências.</div>}
      </section>
    </div>
    <section className="s21-panel">
      <h2><PackagePlus size={21}/> Insumos por unidade (UN)</h2>
      <p>Acessórios e outros itens internos não são vendidos nem descontados automaticamente por volume. Registre entradas, saídas e ajustes em <Link to="/estoque">Estoque</Link> e compras em <Link to="/compras">Compras</Link>.</p>
      {!unitItems.length?<div className="s21-empty">Nenhum insumo por unidade cadastrado.</div>:<div className="s21-scroll"><table><thead><tr><th>Insumo</th><th>Saldo atual</th><th>Custo por unidade</th><th>Compras recebidas no período</th><th>Saídas (custo estimado)</th><th>Situação</th></tr></thead><tbody>{unitItems.map(p=><tr key={p.id}><td><b>{p.name}</b></td><td>{Number(p.stock).toLocaleString('pt-BR',{maximumFractionDigits:0})} UN</td><td>{brl(p.costPerUnit)}</td><td>{brl(report?.unitProducts?.find(x=>x.productId===p.id)?.purchasedCost??'0')}</td><td>{brl(report?.unitProducts?.find(x=>x.productId===p.id)?.usedCost??'0')}</td><td>{p.active?'Ativo':'Inativo'}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="s21-panel">
      <div className="s21-report-head"><div><h2><PackagePlus size={21}/> Fechamento de consumo de líquidos</h2><p>Compras recebidas representam aquisição. O custo dos banhos é separado de entradas manuais e ajustes físicos; não some tudo como se fosse pagamento.</p></div>
        <div className="s21-period"><label>De<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>Até<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label></div>
      </div>
      <div className="s21-scroll"><table><thead><tr><th>Insumo</th><th>Baixa por banhos</th><th>Ajuste físico</th><th>Custo dos banhos</th><th>Ajustes (custo)</th><th>Compras recebidas</th><th>Entradas manuais (estim.)</th><th>Saldo atual</th></tr></thead>
      <tbody>{report?.products.map(p=><tr key={p.productId}><td><b>{p.name}</b><small>{p.automaticCount} automáticas · {p.manualCount} manuais · {p.countChecks} conferências</small></td><td>{ml(p.estimatedMl)}</td><td>{ml(p.physicalDifferenceMl)}</td><td><b>{brl(p.consumedCost)}</b></td><td>{brl(p.adjustmentCost)}</td><td>{brl(p.purchasedCost)}</td><td>{brl(p.manualEntryCost)}</td><td>{ml(p.currentMl)}</td></tr>)}</tbody></table>
      </div>
      <p className="s21-footnote">Para entradas por compra, use <Link to="/compras">Compras</Link> ou <Link to="/estoque">Estoque</Link>. Informe a quantidade de embalagens; a conversão em mL é automática. O custo de banho é estimado pelo custo médio no momento da baixa. Ajustes positivos de custo representam perdas; negativos representam saldo recuperado.</p>
    </section>
  </main>
}
