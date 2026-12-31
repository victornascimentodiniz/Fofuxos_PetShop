import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Cat, Dog, PawPrint, Search, UserRound, UserRoundPlus, Plus } from 'lucide-react'
import { api } from './api'

type PetRecord = { id:string; name:string; species:string; breed:string|null; sex:string|null; weightKg:string|null; coat:string|null; allergies:string|null; careNotes:string|null }
type Tutor = { id:string; name:string; phone:string|null; pets:PetRecord[] }
type CustomerPage = {data:Tutor[];pagination:{page:number;pageSize:number;total:number;totalPages:number}}
export type IntakePet = PetRecord & { customer:{name:string;phone:string|null} }
type Props = {
  terminalCode:string
  canCreateCustomer:boolean
  canCreatePet:boolean
  onSelect:(pet:IntakePet|null)=>void
  onContinue:()=>void
  onCancel:()=>void
  onBusyChange:(busy:boolean)=>void
}
const emptyCustomer = {name:'',phone:'',document:''}
const emptyPet = {name:'',species:'DOG',breed:'',sex:'UNKNOWN',weightKg:'',coat:'',allergies:'',careNotes:''}
const errorMessage = (e:unknown) => e instanceof Error ? e.message : 'Não foi possível concluir a operação.'
const petSpeciesLabel = (species:string) => {
  const normalized=species.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  return ['cat','gato','gata','felino','felina'].includes(normalized)?'Gato':['dog','cao','caes','cachorro','canino','canina'].includes(normalized)?'Cão':species
}
const petDetails = (pet:PetRecord) => [petSpeciesLabel(pet.species),pet.breed,pet.weightKg?pet.weightKg+' kg':null].filter(Boolean).join(' · ')
const digits = (value:string) => value.replace(/\D/g,'')

export default function BathIntakePicker({terminalCode,canCreateCustomer,canCreatePet,onSelect,onContinue,onCancel,onBusyChange}:Props) {
  const [query,setQuery] = useState('')
  const [showLookup,setShowLookup] = useState(false)
  const [page,setPage] = useState(1)
  const [result,setResult] = useState<CustomerPage|null>(null)
  const resultList=useRef<HTMLDivElement>(null)
  const [tutor,setTutor] = useState<Tutor|null>(null)
  const [pet,setPet] = useState<PetRecord|null>(null)
  const [mode,setMode] = useState<'lookup'|'newCustomer'|'newPet'>('lookup')
  const [customerForm,setCustomerForm] = useState(emptyCustomer)
  const [petForm,setPetForm] = useState(emptyPet)
  const [loading,setLoading] = useState(false)
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [revision,setRevision] = useState(0)

  useEffect(()=>{
    if (!showLookup || tutor || mode !== 'lookup') {
      setResult(null);setLoading(false);return
    }
    let active=true
    setLoading(true);setError('');setResult(null)
    const timeout=window.setTimeout(()=>{
      void api<CustomerPage>('GET',`/bath/intake/customers?terminalCode=${encodeURIComponent(terminalCode)}&search=${encodeURIComponent(query.trim())}&page=${page}`).then(data=>{
        if (!active) return
        if (!Array.isArray(data?.data)||data.pagination?.pageSize!==15) throw new Error('Resposta de pesquisa incompatível. Reinicie a API atualizada.')
        setResult(data)
        resultList.current?.scrollTo({top:0})
      }).catch(e=>{if(active){setResult(null);setError(errorMessage(e))}})
        .finally(()=>{if(active)setLoading(false)})
    },query.trim()?250:0)
    return ()=>{active=false;window.clearTimeout(timeout)}
  },[showLookup,query,page,tutor,mode,terminalCode,revision])

  function openLookup() {
    setShowLookup(true);setPage(1);setQuery('');setResult(null);setLoading(true);setError('')
  }
  function filterClients(value:string) {
    setQuery(value);setPage(1);setResult(null);setLoading(true);setError('')
  }
  function changePage(value:number) {
    setPage(value);setResult(null);setLoading(true);setError('')
  }

  function selectTutor(next:Tutor) {
    setTutor(next);setPet(null);onSelect(null);setMode('lookup');setError('');setNotice('')
  }
  function choosePet(next:PetRecord,owner:Tutor) {
    setPet(next);onSelect({...next,customer:{name:owner.name,phone:owner.phone}});setError('')
  }
  function changeTutor() {
    setTutor(null);setPet(null);onSelect(null);setMode('lookup');setNotice('');openLookup()
  }
  function newCustomer() {
    setCustomerForm(emptyCustomer)
    setMode('newCustomer');setError('');setNotice('')
  }
  function newPet() {
    setPetForm(emptyPet);setMode('newPet');setError('');setNotice('')
  }
  function stopForm() {setMode('lookup');setError('');setNotice('');if(!tutor)openLookup()}
  function setPending(value:boolean) {setSaving(value);onBusyChange(value)}
  async function saveCustomer() {
    if (saving || !canCreateCustomer) return
    const name=customerForm.name.trim(), phone=digits(customerForm.phone), document=digits(customerForm.document)
    if(name.length<2){setError('Informe o nome do tutor.');return}
    if(phone && !/^\d{8,15}$/.test(phone)){setError('Informe um telefone válido com DDD.');return}
    if(document && !/^(\d{11}|\d{14})$/.test(document)){setError('CPF/CNPJ deve ter 11 ou 14 dígitos.');return}
    setPending(true);setError('')
    try {
      const created=await api<Tutor>('POST','/bath/intake/customers',{
        terminalCode,name,...(phone?{phone}:{}),...(document?{document}:{}),
      })
      selectTutor(created);setNotice('Tutor cadastrado com sucesso.')
      if(canCreatePet){setPetForm(emptyPet);setMode('newPet')}
    } catch(e){setError(errorMessage(e))}
    finally{setPending(false)}
  }
  async function savePet() {
    if(saving||!tutor||!canCreatePet)return
    const name=petForm.name.trim(),weightKg=petForm.weightKg.trim().replace(',','.')
    if(!name){setError('Informe o nome do pet.');return}
    if(weightKg && (!/^\d{1,5}(\.\d{1,3})?$/.test(weightKg)||Number(weightKg)<=0)){setError('Informe um peso válido ou deixe em branco.');return}
    setPending(true);setError('')
    try{
      const {breed,sex,species,coat,allergies,careNotes}=petForm
      const created=await api<PetRecord>('POST',`/bath/intake/customers/${tutor.id}/pets`,{
        terminalCode,name,species,sex,...(weightKg?{weightKg}:{}),...(breed.trim()?{breed:breed.trim()}:{}),
        ...(coat.trim()?{coat:coat.trim()}:{}),...(allergies.trim()?{allergies:allergies.trim()}:{}),...(careNotes.trim()?{careNotes:careNotes.trim()}:{}),
      })
      const updated={...tutor,pets:[...tutor.pets,created]}
      setTutor(updated);choosePet(created,updated);setMode('lookup');setNotice('Pet cadastrado e selecionado.')
    } catch(e){setError(errorMessage(e))}
    finally{setPending(false)}
  }

  return <div className="bath-intake-picker">
    {notice&&<div className="bath-intake-success" role="status"><CheckCircle2 size={16}/> {notice}</div>}
    {mode==='newCustomer' ? <form className="bath-intake-form" onSubmit={e=>{e.preventDefault();void saveCustomer()}}>
      <h4><UserRoundPlus size={18}/> Cadastrar tutor</h4>
      <label>Nome do tutor *<input autoFocus required maxLength={150} value={customerForm.name} disabled={saving} onChange={e=>setCustomerForm(old=>({...old,name:e.target.value}))} placeholder="Nome completo"/></label>
      <div className="bath-intake-fields">
        <label>Telefone / WhatsApp<input inputMode="tel" maxLength={22} value={customerForm.phone} disabled={saving} onChange={e=>setCustomerForm(old=>({...old,phone:e.target.value}))} placeholder="(34) 99999-9999"/></label>
        <label>CPF ou CNPJ (opcional)<input inputMode="numeric" maxLength={18} value={customerForm.document} disabled={saving} onChange={e=>setCustomerForm(old=>({...old,document:e.target.value}))} placeholder="Somente números"/></label>
      </div>
      <p className="bath-hint">O cadastro será salvo no Gerencial. Os demais dados podem ser completados depois.</p>
      {error&&<p className="bath-settings-error" role="alert">{error}</p>}
      <div className="bath-modalactions"><button type="button" className="bath-btn bath-outline" onClick={stopForm} disabled={saving}>Voltar à pesquisa</button><button type="submit" className="bath-btn bath-green" disabled={saving||!canCreateCustomer}>{saving?'Salvando...':'Salvar tutor'}</button></div>
    </form> : tutor ? <>
      <div className="bath-intake-selected">
        <div className="bath-intake-avatar"><UserRound size={21}/></div><div><small>Tutor selecionado</small><strong>{tutor.name}</strong><small>{tutor.phone||'Telefone não informado'}</small></div>
        <button type="button" className="bath-btn bath-outline" disabled={saving} onClick={changeTutor}>Trocar</button>
      </div>
      {mode==='newPet' ? <form className="bath-intake-form" onSubmit={e=>{e.preventDefault();void savePet()}}>
        <h4><PawPrint size={18}/> Cadastrar pet</h4>
        <div className="bath-intake-fields">
          <label>Nome do pet *<input autoFocus required maxLength={100} value={petForm.name} disabled={saving} onChange={e=>setPetForm(old=>({...old,name:e.target.value}))} placeholder="Nome do pet"/></label>
          <label>Espécie *<select value={petForm.species} disabled={saving} onChange={e=>setPetForm(old=>({...old,species:e.target.value}))}><option value="DOG">Cão</option><option value="CAT">Gato</option></select></label>
          <label>Raça<input maxLength={100} value={petForm.breed} disabled={saving} onChange={e=>setPetForm(old=>({...old,breed:e.target.value}))} placeholder="Ex.: Golden"/></label>
          <label>Sexo<select value={petForm.sex} disabled={saving} onChange={e=>setPetForm(old=>({...old,sex:e.target.value}))}><option value="UNKNOWN">Não informado</option><option value="MALE">Macho</option><option value="FEMALE">Fêmea</option></select></label>
          <label>Peso (kg)<input inputMode="decimal" maxLength={9} value={petForm.weightKg} disabled={saving} onChange={e=>setPetForm(old=>({...old,weightKg:e.target.value}))} placeholder="Ex.: 8,5"/></label>
          <label>Pelagem<input maxLength={120} value={petForm.coat} disabled={saving} onChange={e=>setPetForm(old=>({...old,coat:e.target.value}))} placeholder="Cor / tipo de pelo"/></label>
        </div>
        <label>Alergias<textarea rows={2} maxLength={2000} value={petForm.allergies} disabled={saving} onChange={e=>setPetForm(old=>({...old,allergies:e.target.value}))} placeholder="Ex.: alergia a perfume"/></label>
        <label>Cuidados especiais<textarea rows={2} maxLength={2000} value={petForm.careNotes} disabled={saving} onChange={e=>setPetForm(old=>({...old,careNotes:e.target.value}))} placeholder="Orientações importantes"/></label>
        {error&&<p className="bath-settings-error" role="alert">{error}</p>}
        <div className="bath-modalactions"><button type="button" className="bath-btn bath-outline" disabled={saving} onClick={stopForm}>Cancelar cadastro</button><button type="submit" className="bath-btn bath-green" disabled={saving||!canCreatePet}>{saving?'Salvando...':'Salvar pet'}</button></div>
      </form> : <>
        <div className="bath-intake-sectionhead"><h4>Selecione o pet</h4><button type="button" className="bath-btn bath-outline" disabled={!canCreatePet} onClick={newPet}><Plus size={16}/> Cadastrar pet</button></div>
        {tutor.pets.length ? <div className="bath-intake-results">{tutor.pets.map(item=><button type="button" className={'bath-intake-result'+(pet?.id===item.id?' is-selected':'')} key={item.id} aria-pressed={pet?.id===item.id} onClick={()=>choosePet(item,tutor)}><span className="bath-intake-avatar">{petSpeciesLabel(item.species)==='Gato'?<Cat size={21}/>:<Dog size={21}/>}</span><span className="bath-intake-resultcopy"><strong>{item.name}</strong><small>{petDetails(item)}</small>{item.allergies&&<small className="bath-intake-allergy">Alergias: {item.allergies}</small>}</span>{pet?.id===item.id&&<CheckCircle2 size={20}/>}</button>)}</div>:<p className="bath-intake-empty">Esse tutor ainda não tem pets ativos cadastrados.</p>}
        {!canCreatePet&&<p className="bath-hint">Para cadastrar pets, o perfil precisa da permissão Cadastrar pets.</p>}
        <div className="bath-modalactions"><button type="button" className="bath-btn bath-outline" onClick={onCancel}>Cancelar</button><button type="button" className="bath-btn bath-green" disabled={!pet} onClick={onContinue}>Continuar <ArrowRight size={17}/></button></div>
      </>}
    </> : <>
      <div className="bath-intake-sectionhead"><h4>Encontrar tutor</h4><button type="button" className="bath-btn bath-outline" disabled={!canCreateCustomer} onClick={newCustomer}><UserRoundPlus size={17}/> Novo cliente</button></div>
      {!showLookup ? <button type="button" className="bath-btn bath-blue bath-intake-open-search" onClick={openLookup}><Search size={19}/> Pesquisar clientes</button> : <>
        <label htmlFor="bath-tutor-search">Pesquisar por nome, telefone, CPF/CNPJ ou pet</label>
        <div className="bath-intake-search"><Search size={20}/><input id="bath-tutor-search" autoFocus maxLength={100} value={query} onChange={e=>filterClients(e.target.value)} placeholder="Filtrar nome do cliente..." autoComplete="off"/></div>
        {error ? <div role="alert" className="bath-settings-error">{error} <button type="button" className="bath-btn bath-outline" onClick={()=>setRevision(value=>value+1)}>Tentar novamente</button></div>
        : loading ? <p className="bath-intake-empty" role="status">Pesquisando clientes...</p>
        : result && result.pagination.total>0 ? <>
          <div className="bath-intake-results bath-intake-customer-list" ref={resultList}>
            {result.data.map(item=><button type="button" className="bath-intake-result" key={item.id} onClick={()=>selectTutor(item)}><span className="bath-intake-avatar"><UserRound size={19}/></span><span className="bath-intake-resultcopy"><strong>{item.name}</strong><small>{item.phone||'Sem telefone'} · {item.pets.length ? item.pets.map(p=>p.name).join(', ') : 'Sem pets cadastrados'}</small></span><ArrowRight size={17}/></button>)}
          </div>
          <div className="bath-intake-pagination">
            <div className="bath-intake-pagecount" role="status">
              <strong>{(result.pagination.page-1)*result.pagination.pageSize+1}–{Math.min(result.pagination.page*result.pagination.pageSize,result.pagination.total)} de {result.pagination.total} clientes</strong>
              <small>Página {result.pagination.page} de {result.pagination.totalPages}</small>
            </div>
            <div className="bath-intake-pager">
              <button type="button" className="bath-btn bath-outline" disabled={loading||result.pagination.page<=1} onClick={()=>changePage(result.pagination.page-1)}><ChevronLeft size={16}/> Anterior</button>
              <button type="button" className="bath-btn bath-outline" disabled={loading||result.pagination.page>=result.pagination.totalPages} onClick={()=>changePage(result.pagination.page+1)}>Próxima <ChevronRight size={16}/></button>
            </div>
          </div>
        </> : result ? <p className="bath-intake-empty">{query.trim()?'Nenhum tutor encontrado. Confira a pesquisa ou cadastre um novo cliente.':'Nenhum cliente ativo cadastrado. Use Novo cliente para cadastrar.'}</p> : null}
      </>}
      {!canCreateCustomer&&<p className="bath-hint">Para cadastrar clientes, o perfil precisa da permissão Cadastrar clientes.</p>}
      <div className="bath-modalactions"><button type="button" className="bath-btn bath-outline" onClick={onCancel}>Cancelar</button></div>
    </>}
  </div>
}
