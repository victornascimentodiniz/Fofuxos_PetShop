import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PawPrint, ShoppingCart, Wallet, Search, Plus, Minus, Trash2, CreditCard, Banknote, QrCode, Lock, Unlock, Package, Scale, X, CheckCircle2, AlertTriangle, LogOut, LoaderCircle, RefreshCw, Eye, EyeOff, Moon, Sun, Bone, Heart, ToyBrick, Shapes, Dog, Cat, Droplets, Scissors, Gift, Tag, Keyboard, Truck } from 'lucide-react'
import { api, money, decimal, validMoney, cashShiftLabel } from './api'
import BathBoard from './BathBoard'
import DeliveriesBoard from './DeliveriesBoard'
import CashControl from './CashControl'
import PosConfirmDialog from './PosConfirmDialog'
import './fofuxos-20-30.css'
import type { Operator, PosLoginOperator, Product, Cash, CashShift, Sale } from './api'
import './cash-shift-delivery.css'

type AttendanceGroup = { id: string; name: string; icon: string; color: string; sortOrder: number; products: Product[] }
type Page = 'venda' | 'caixa' | 'banho' | 'entregas'
type CartItem = { product: Product; quantity: number }
type ReadyVisit = { id: string; pet: { name: string; customer: { name: string } }; lines: { id: string; productId: string; name: string; unitPrice: string }[] }
type Payment = 'CASH' | 'PIX' | 'DEBIT_CARD' | 'CREDIT_CARD'
type PendingSale = { clientRequestId: string; terminalCode: string; bathVisitId?: string; items: { productId: string; quantity: string }[]; payments: { method: Payment; amount: string; receivedAmount?: string }[] }
const terminalCode = 'CAIXA-01'
const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const calculateItem = (item: CartItem) => Math.round((Number(item.product.salePrice) * item.quantity + Number.EPSILON) * 100) / 100
const readError = (e: unknown) => e instanceof Error ? e.message : 'Erro inesperado.'
function AttendanceIcon({ icon, size = 26 }: { icon: string; size?: number }) {
  switch (icon) {
    case 'bone': return <Bone size={size}/>
    case 'paw-print': return <PawPrint size={size}/>
    case 'heart': return <Heart size={size}/>
    case 'toy-brick': return <ToyBrick size={size}/>
    case 'shapes': return <Shapes size={size}/>
    case 'dog': return <Dog size={size}/>
    case 'cat': return <Cat size={size}/>
    case 'droplets': return <Droplets size={size}/>
    case 'scissors': return <Scissors size={size}/>
    case 'gift': return <Gift size={size}/>
    case 'tag': return <Tag size={size}/>
    default: return <Package size={size}/>
  }
}

export default function App() {
  const [operator, setOperator] = useState<Operator | null>(null)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loginDark, setLoginDark] = useState(false)
  const [desktopDark, setDesktopDark] = useState(false)
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [loginOperators, setLoginOperators] = useState<PosLoginOperator[]>([])
  const [operatorsLoading, setOperatorsLoading] = useState(true)
  const [operatorsError, setOperatorsError] = useState('')
  const passwordInputRef = useRef<HTMLInputElement>(null)
  const productSearchRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [saleConfirmOpen, setSaleConfirmOpen] = useState(false)
  const [page, setPage] = useState<Page>('venda')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [cash, setCash] = useState<Cash | null>(null)
  const [cashLoginAlert, setCashLoginAlert] = useState<'closed' | 'another-operator' | null>(null)
  const cashBelongsToOperator = !!cash && !!operator && cash.openedById === operator.id
  const [products, setProducts] = useState<Product[]>([])
  const [attendanceGroups, setAttendanceGroups] = useState<AttendanceGroup[]>([])
  const [attendanceGroupId, setAttendanceGroupId] = useState<string | null>(null)
  const [groupsLoading, setGroupsLoading] = useState(false)
  const [groupsError, setGroupsError] = useState('')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [readyVisits, setReadyVisits] = useState<ReadyVisit[]>([])
  const [attachedBath, setAttachedBath] = useState<ReadyVisit | null>(null)
  const [showReady, setShowReady] = useState(false)

  const [weightProduct, setWeightProduct] = useState<Product | null>(null)
  const [weight, setWeight] = useState('0,500')
  const [opening, setOpening] = useState('100.00')
  const [openingShift, setOpeningShift] = useState<CashShift|''>('')
  const [openingDriver, setOpeningDriver] = useState('')
  const [closeAmount, setCloseAmount] = useState('')
  const [closeNotes, setCloseNotes] = useState('')
  const [closeBlockers, setCloseBlockers] = useState<string[]>([])
  const [closeChecking, setCloseChecking] = useState(false)
  const [cashModal, setCashModal] = useState<'open' | 'close' | 'supply' | 'withdrawal' | null>(null)
  useEffect(()=>{if(cashModal==='open'){setOpeningShift('');setOpeningDriver('')}},[cashModal])
  useEffect(() => {
    if (cashModal !== 'close') { setCloseBlockers([]); return }
    let active = true
    setCloseChecking(true)
    void api<{ canClose: boolean; blockers: string[] }>('GET', `/pos/cash/closing-check?terminalCode=${terminalCode}`)
      .then(data => { if (active) setCloseBlockers(data.blockers) })
      .catch(e => { if (active) setCloseBlockers([readError(e)]) })
      .finally(() => { if (active) setCloseChecking(false) })
    return () => { active = false }
  }, [cashModal])
  const [movementAmount, setMovementAmount] = useState('')
  const [movementReason, setMovementReason] = useState('')
  const [payment, setPayment] = useState<Payment>('PIX')
  const [received, setReceived] = useState('')
  const [pending, setPending] = useState<PendingSale | null>(null)
  const [lastSale, setLastSale] = useState<Sale | null>(null)
  const total = useMemo(() => cart.reduce((sum, item) => sum + calculateItem(item), 0), [cart])
  const can = (code: string) => !!operator?.permissions?.includes(code)
  // Atalho seguro: F2 foca a pesquisa na tela de vendas, sem alterar o caixa.
  useEffect(() => {
    if (!operator || page !== 'venda' || cashLoginAlert || cashModal || weightProduct) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'F2') {
        event.preventDefault()
        productSearchRef.current?.focus()
        productSearchRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [operator, page, cashLoginAlert, cashModal, weightProduct])


  // Login em janela normal; depois da autenticacao, maximiza o PDV.
  // Ao sair da sessao, restaura o tamanho anterior do login.
  useEffect(() => {
    void window.fofuxos?.windowMode(operator ? 'pdv' : 'login')
  }, [operator])

  const refreshLoginOperators = useCallback(async () => {
    setOperatorsLoading(true)
    setOperatorsError('')
    try {
      const users = await api<PosLoginOperator[]>('GET', '/auth/pos-operators')
      setLoginOperators(users)
    } catch (e) {
      setOperatorsError(readError(e))
      setLoginOperators([])
    } finally { setOperatorsLoading(false) }
  }, [])

  useEffect(() => {
    if (!operator) void refreshLoginOperators()
  }, [operator, refreshLoginOperators])

  function selectLoginOperator(person: PosLoginOperator) {
    if (busy) return
    setUsername(person.username)
    setPassword('')
    setError('')
    passwordInputRef.current?.focus()
  }

  const refreshCash = useCallback(async () => {
    const result = await api<Cash | null>('GET', `/pos/cash/current?terminalCode=${terminalCode}`)
    setCash(result)
    return result
  }, [])
  const refreshProducts = useCallback(async (term = '') => {
    const result = await api<Product[]>('GET', `/pos/sales/products?search=${encodeURIComponent(term)}`)
    setProducts(result)
  }, [])
  const refreshAttendanceGroups = useCallback(async () => {
    setGroupsLoading(true)
    setGroupsError('')
    try {
      const result = await api<AttendanceGroup[]>('GET', '/pos/attendance-groups')
      setAttendanceGroups(result)
    } catch (e) {
      setGroupsError(readError(e))
      setAttendanceGroups([])
    } finally {
      setGroupsLoading(false)
    }
  }, [])
  useEffect(() => {
    if (!operator) return
    let cancelled = false
    const id = window.setTimeout(() => {
      void refreshProducts(search).catch((e) => { if (!cancelled) setError(readError(e)) })
    }, 280)
    return () => { cancelled = true; window.clearTimeout(id) }
  }, [operator, search, refreshProducts])
  useEffect(() => {
    if (operator) void refreshAttendanceGroups()
    else { setAttendanceGroups([]); setAttendanceGroupId(null); setGroupsError('') }
  }, [operator, refreshAttendanceGroups])

  useEffect(() => {
    if (!operator || page !== 'venda') return
    let cancelled = false
    void api<ReadyVisit[]>('GET', `/bath/ready?terminalCode=${terminalCode}&fulfillmentMode=PICKUP`)
      .then(visits => { if (!cancelled) setReadyVisits(visits) })
      .catch(() => { if (!cancelled) setReadyVisits([]) })
    return () => { cancelled = true }
  }, [operator, page])

  async function login(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const loginData = await api<unknown>('POST', '/auth/login', { username: username.trim(), password })
      let user = (loginData as { user?: Operator })?.user
      if (!user) {
        try {
          const me = await api<Operator | { user: Operator }>('GET', '/auth/me')
          user = 'user' in me ? me.user : me
        } catch { /* A API pode retornar o usuário diretamente no login. */ }
      }
      if (!user || !Array.isArray(user.permissions)) throw new Error('Autenticado, mas a API não retornou o usuário com suas permissões. Verifique os endpoints /auth/login e /auth/me.')
      if (user.mustChangePassword) throw new Error('Este usuário precisa trocar a senha pelo gerencial antes de usar o PDV.')
      if (!user.permissions.includes('pos.access')) throw new Error('Seu perfil não possui permissão pos.access.')
      // Consulte a sessao antes de liberar as operacoes do PDV.
      // A verificacao do caixa e feita APOS a autenticacao.
      const currentCash = await refreshCash()
      setAttendanceGroupId(null); setOperator(user); setPassword(''); setCart([]);setAttachedBath(null); setPage(currentCash?.openedById === user.id ? 'venda' : 'caixa')
      if (!currentCash) {
        setCashLoginAlert('closed')
        setNotice('Login realizado. Abra seu caixa para comecar as operacoes.')
      } else if (currentCash.openedById !== user.id) {
        setCashLoginAlert('another-operator')
        setNotice('Existe um caixa aberto neste terminal por outro operador.')
      } else {
        setCashLoginAlert(null)
        setNotice('Login realizado. Seu caixa ja esta aberto: voce pode vender.')
      }
    } catch (e) {
      setError(readError(e))
      await window.fofuxos?.clearSession()
      setOperator(null); setCashLoginAlert(null); setCash(null)
    } finally { setBusy(false) }
  }
  async function logout() {
    if (pending) { setError('Resolva a venda pendente antes de encerrar a sessão.'); return }
    try { await api('POST', '/auth/logout', {}) } catch { /* encerra ao menos a sessão local */ }
    await window.fofuxos.clearSession(); setOperator(null); setCart([]);setAttachedBath(null); setCash(null); setCashLoginAlert(null); setNotice(''); setError('')
  }
  async function loadReady() {
    try {setReadyVisits(await api<ReadyVisit[]>('GET',`/bath/ready?terminalCode=${terminalCode}&fulfillmentMode=PICKUP`));setShowReady(true);setError('')}
    catch(e){setError(readError(e))}
  }
  function attachVisit(visit: ReadyVisit) {
    if (!cashBelongsToOperator || pending) {setError('Abra o caixa e conclua a venda pendente antes de associar um banho.');return}
    const serviceItems: CartItem[] = visit.lines.map((line,index)=>({product:{id:line.productId,code:-index-1,barcode:null,name:line.name,
      unit:'UN',saleType:'UNIT',salePrice:line.unitPrice,currentStock:'0',controlStock:false},quantity:1}))
    const withoutOld = attachedBath ? cart.filter(i=>!attachedBath.lines.some(l=>l.productId===i.product.id)):cart
    if (withoutOld.some(i=>serviceItems.some(si=>si.product.id===i.product.id))) {
      setError('Remova do carrinho os serviços avulsos já existentes antes de associar este atendimento.')
      return
    }
    setCart([...withoutOld,...serviceItems])
    setAttachedBath(visit)
    setShowReady(false)
  }
  function detachVisit() {
    if(pending)return
    setCart(old=>old.filter(i=>!attachedBath?.lines.some(l=>l.productId===i.product.id)))
    setAttachedBath(null)
  }
  function addItem(product: Product, quantity = 1) {
    if (pending) { setError('Existe uma venda pendente. Reenvie-a antes de alterar o carrinho.'); return }
    if (!cashBelongsToOperator) { setPage('caixa'); setError('Voce precisa ter um caixa aberto em seu nome para vender.'); return }
    if (!can('pos.sell')) { setError('Usuário sem permissão pos.sell.'); return }
    if (attachedBath?.lines.some(line=>line.productId===product.id)) {setError('Este serviço já está incluído no banho.');return}
    setCart((old) => {
      const current = old.find((x) => x.product.id === product.id)
      return current
        ? old.map((x) => x.product.id === product.id ? { ...x, quantity: Math.round((x.quantity + quantity) * 1000) / 1000 } : x)
        : [...old, { product, quantity }]
    })
    setError('')
  }
  function editQuantity(id: string, delta: number) {
    if (pending) return
    setCart((old) => old.map((x) => x.product.id === id ? { ...x, quantity: Math.max(1, x.quantity + delta) } : x))
  }
  function saveWeight() {
    if (!weightProduct) return
    const n = decimal(weight)
    if (!/^\d{1,11}(\.\d{1,3})?$/.test(n) || Number(n) <= 0) { setError('Digite o peso com até três casas decimais.'); return }
    addItem(weightProduct, Number(n)); setWeightProduct(null)
  }
  async function cashAction() {
    if (!cashModal) return
    setBusy(true); setError('')
    try {
      if (cashModal !== 'open' && !cashBelongsToOperator) throw new Error('Somente o operador que abriu este caixa pode realizar esta operacao.')
      if (cashModal === 'open') {
        if (!validMoney(opening)) throw new Error('Valor inicial inválido.')
        if (!openingShift) throw new Error('Selecione o turno da manhã ou da tarde.')
        await api('POST', '/pos/cash/open', { terminalCode, openingAmount: decimal(opening), shift:openingShift, defaultDriverName:openingDriver.trim()||undefined })
      } else if (cashModal === 'close') {
        if (cart.length || pending) throw new Error('Conclua ou limpe a venda atual antes de fechar o caixa.')
        if (!validMoney(closeAmount)) throw new Error('Informe o valor contado em dinheiro.')
        await api('POST', '/pos/cash/close', { terminalCode, closingDeclaredAmount: decimal(closeAmount), notes: closeNotes.trim() || undefined })
      } else {
        if (!validMoney(movementAmount, false) || movementReason.trim().length < 3) throw new Error('Informe valor maior que zero e motivo com três caracteres ou mais.')
        await api('POST', `/pos/cash/${cashModal}`, { terminalCode, amount: decimal(movementAmount), reason: movementReason.trim() })
      }
      setCashModal(null); setMovementAmount(''); setMovementReason(''); setCloseNotes('')
      const currentCash = await refreshCash()
      void refreshLoginOperators()
      if (cashModal === 'open' && currentCash?.openedById === operator?.id) {
        setCashLoginAlert(null)
        setPage('venda')
        setNotice('Seu caixa foi aberto! Agora voce pode registrar vendas.')
      } else if (cashModal === 'close') {
        setCashLoginAlert('closed')
        setPage('caixa')
        setNotice('Caixa fechado. Abra um novo caixa antes de voltar a vender.')
      } else {
        setNotice('Operação de caixa registrada no servidor.')
      }
    } catch (e) { setError(readError(e)) } finally { setBusy(false) }
  }
  function buildSale(): PendingSale {
    if (cart.length === 0 || total <= 0) throw new Error('Adicione produtos antes de finalizar.')
    if (payment === 'CASH' && (!validMoney(received) || Number(decimal(received)) < total)) throw new Error('Informe um valor recebido igual ou superior ao total da venda.')
    return {
      clientRequestId: crypto.randomUUID(), terminalCode, ...(attachedBath ? { bathVisitId: attachedBath.id }:{}),
      items: cart.filter(x=>!attachedBath?.lines.some(l=>l.productId===x.product.id)).map((x) => ({ productId: x.product.id, quantity: x.quantity.toFixed(3) })),
      payments: [{ method: payment, amount: total.toFixed(2), ...(payment === 'CASH' ? { receivedAmount: Number(decimal(received)).toFixed(2) } : {}) }],
    }
  }
  function requestFinalize() {
    if (busy || !cashBelongsToOperator || !can('pos.sell')) return
    if (pending) { void finalize(); return } // Reenvio idempotente da mesma transação
    try { buildSale(); setError(''); setSaleConfirmOpen(true) }
    catch (e) { setError(readError(e)) }
  }
  async function finalize() {
    if (!cashBelongsToOperator || !can('pos.sell') || busy) {
      if (!cashBelongsToOperator) { setPage('caixa'); setError('Abra seu caixa antes de finalizar uma venda.') }
      return
    }
    let sale: PendingSale
    try { sale = pending || buildSale() } catch (e) { setError(readError(e)); return }
    setPending(sale); setBusy(true); setError(''); setNotice('')
    try {
      const result = await api<Sale>('POST', '/pos/sales', sale)
      setLastSale(result); setPending(null); setCart([]); setReceived('');setAttachedBath(null);setReadyVisits([])
      setNotice(`Venda #${result.number} registrada com sucesso no servidor (${money(result.totalAmount)}).`)
      await Promise.allSettled([refreshCash(), refreshProducts(search)])
    } catch (e) {
      setError(`${readError(e)} A venda pode ter sido registrada; use "Reenviar mesma venda" para confirmar sem duplicar.`)
    } finally { setBusy(false) }
  }
  const paymentMethods: { id: Payment; label: string }[] = [
    { id: 'PIX', label: 'Pix' }, { id: 'CASH', label: 'Dinheiro' },
    { id: 'DEBIT_CARD', label: 'Débito' }, { id: 'CREDIT_CARD', label: 'Crédito' },
  ]
  if (!operator) return (
    <div className={`stitch-login-screen${loginDark ? ' stitch-login-dark' : ''}`}>
      <div className="stitch-login-frame">
        <header className="stitch-login-topbar">
          <div className="stitch-login-brand">
            <span className="stitch-login-brand-icon"><img src="./fofuxos-simbolo.png" alt="Símbolo oficial Fofuxos" /></span>
            <span><strong>Fofuxos PDV</strong><small>Terminal {terminalCode} · Windows Desktop</small></span>
          </div>
          <button type="button" className="stitch-login-theme" onClick={() => setLoginDark(d => !d)} aria-label={loginDark ? 'Ativar modo claro' : 'Ativar modo escuro'}>
            {loginDark ? <Sun size={15}/> : <Moon size={15}/>} {loginDark ? 'Modo Claro' : 'Modo Escuro'}
          </button>
        </header>
        <div className="stitch-login-center">
          <section className="stitch-login-intro" aria-label="Apresentação do Fofuxos">
            <span className="stitch-login-chip"><PawPrint size={13}/> Pet Shop &amp; Banho e Tosa</span>
            <h1>Bem-vindo ao Fofuxos PDV</h1>
            <p>Selecione seu usuário e digite sua senha para iniciar o atendimento no balcão.</p>
            <div className="stitch-login-illustration" aria-hidden="true">
              <div className="stitch-login-illustration-halo"/>
              <div className="stitch-login-pet-icons"><Dog size={80} strokeWidth={1.4}/><Cat size={62} strokeWidth={1.4}/></div>
              <div className="stitch-login-counter"><PawPrint size={18}/> FOFUXOS PET SHOP</div>
            </div>
            <div className="stitch-login-connection">
              <span className={operatorsError ? 'stitch-status-off' : operatorsLoading ? 'stitch-status-loading' : 'stitch-status-on'}/>
              <span>{operatorsError ? 'Não foi possível consultar a API' : operatorsLoading ? 'Verificando conexão...' : 'Operadores carregados'}</span>
            </div>
          </section>
          <form className="stitch-login-form" onSubmit={(e) => void login(e)}>
            <div className="stitch-login-form-heading">
              <h2>Identificação do Operador</h2>
              <p>Escolha quem está operando este terminal agora.</p>
            </div>
            <div className="stitch-login-form-operators">
              <div className="stitch-login-operator-heading">
                <span>Operadores disponíveis</span>
                <button type="button" className="stitch-login-refresh" disabled={operatorsLoading || busy} onClick={() => void refreshLoginOperators()} title="Atualizar operadores"><RefreshCw size={15} className={operatorsLoading ? 'spin' : ''}/></button>
              </div>
              {operatorsError && <div className="errorline"><AlertTriangle size={16}/><span>{operatorsError}. Digite seu usuário manualmente.</span></div>}
              <div className="stitch-login-operators-grid">
                {operatorsLoading ? <p className="stitch-login-empty"><LoaderCircle className="spin" size={17}/> Buscando operadores...</p> :
                 loginOperators.length === 0 ? <p className="stitch-login-empty">Nenhum operador encontrado. Digite seu usuário abaixo.</p> :
                 loginOperators.map((person, idx) => (
                   <button key={person.username} type="button" className={`stitch-login-person ${username === person.username ? 'selected' : ''} ${person.cashOpen ? 'has-open-cash' : ''}`} disabled={busy} onClick={() => selectLoginOperator(person)} aria-pressed={username === person.username}>
                     <span className={`stitch-login-avatar stitch-login-avatar-${idx % 4}`}>{person.name.trim().slice(0,2).toLocaleUpperCase('pt-BR')}</span>
                     <strong title={person.name}>{person.name}</strong>
                     <small title={person.username}>@{person.username}</small>
                     {person.cashOpen && <span className="stitch-operator-cash-open"><Unlock size={12}/> Caixa aberto{person.terminalCode ? ` · ${person.terminalCode}` : ''}</span>}
                     {username === person.username && <CheckCircle2 className="stitch-login-person-check" size={14}/>}
                   </button>
                 ))}
              </div>
            </div>
            <label className="stitch-login-label" htmlFor="pdv-username">Usuário</label>
            <input id="pdv-username" className="stitch-login-input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Selecione acima ou digite o login" required disabled={busy}/>
            <label className="stitch-login-label" htmlFor="pdv-password">Senha de acesso{username ? ` (${loginOperators.find(p => p.username === username)?.name || username})` : ''}</label>
            <div className="stitch-login-password-field">
              <Lock size={18}/>
              <input id="pdv-password" ref={passwordInputRef} type={showLoginPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e)=>setPassword(e.target.value)} placeholder="Digite sua senha" required disabled={busy}/>
              <button type="button" onClick={() => setShowLoginPassword(v => !v)} aria-label={showLoginPassword ? 'Ocultar senha' : 'Mostrar senha'}>{showLoginPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
            </div>
            {error && <div className="errorline"><AlertTriangle size={17}/><span>{error}</span></div>}
            <button className="stitch-login-submit" type="submit" disabled={busy || !username.trim() || !password}>
              {busy ? <LoaderCircle className="spin" size={17}/> : <Unlock size={17}/>} {busy ? 'Entrando...' : 'ENTRAR NO CAIXA'}
            </button>
            <div className="stitch-login-form-footer"><span>Pressione Enter para entrar</span><button type="button" onClick={() => void window.fofuxos.quit()} disabled={busy}><LogOut size={14}/> Sair do aplicativo</button></div>
          </form>
        </div>
        <footer className="stitch-login-bottom">Fofuxos Pet Shop · Uso interno exclusivo para operadores autorizados</footer>
      </div>
    </div>
  )
  return <div className={`shell stitch-workspace${desktopDark ? ' stitch-dark' : ''}`}>
    <aside className="sidebar stitch-sidebar">
      <div className="logo"><div className="logoicon"><img src="./fofuxos-simbolo.png" alt="Símbolo oficial Fofuxos" /></div><div><strong>Fofuxos PDV</strong><small>Balcão 01</small></div></div>
      <nav className="stitch-nav" aria-label="Navegação do PDV">
        <button className={'nav '+(page==='venda'?'active':'')} onClick={()=>{if (!cashBelongsToOperator) {setPage('caixa');setCashLoginAlert(cash ? 'another-operator' : 'closed')} else setPage('venda')}}><ShoppingCart size={19}/> Frente de Caixa</button>
        <button className={'nav '+(page==='caixa'?'active':'')} onClick={()=>setPage('caixa')}><Wallet size={19}/> Controle de Caixa</button>
        <button className={'nav '+(page==='banho'?'active':'')} onClick={()=>{setCashLoginAlert(null);setPage('banho')}}><Scissors size={19}/> Banho e Tosa</button>
        <button className={'nav '+(page==='entregas'?'active':'')} onClick={()=>{setCashLoginAlert(null);setPage('entregas')}}><Truck size={19}/> Entregas</button>
      </nav>
      <div className="sidebottom">
        <div className={`stitch-sidebar-cash${cashBelongsToOperator ? ' is-open' : ''}`}><span className="dot"/><div><strong>Caixa {cashBelongsToOperator ? 'aberto' : cash ? 'de outro operador' : 'fechado'}</strong><small>{terminalCode}{cash?.shift ? ` · ${cashShiftLabel(cash.shift)}` : ''}</small></div></div>
        <button className="stitch-sidebar-theme" type="button" onClick={()=>setDesktopDark(v=>!v)}>{desktopDark ? <Sun size={16}/> : <Moon size={16}/>} {desktopDark ? 'Modo Claro' : 'Modo Escuro'}</button>
        <div className="operator"><div className="avatar">{operator.name?.slice(0,2).toUpperCase()}</div><div><strong>{operator.name}</strong><small>Operador(a)</small></div><button title="Sair" onClick={()=>void logout()}><LogOut size={18}/></button></div>
      </div>
    </aside>
    <main>
      <header className="topbar stitch-topbar">
        <div><h1>{page==='venda'?'Frente de Caixa':page==='caixa'?'Controle de Caixa':page==='banho'?'Central de Banho e Tosa':'Entregas e Recebimentos'}</h1></div>
        <div className="headeractions">
          {page==='venda'&&<span className="stitch-shortcuts"><span>F2 <b>Buscar</b></span></span>}
          <button className="secondary small" title="Atualizar situação do caixa" onClick={()=>void refreshCash().then(result=>{if (!result) {setCashLoginAlert('closed');setPage('caixa')} else if (result.openedById !== operator.id) {setCashLoginAlert('another-operator');setPage('caixa')} else setCashLoginAlert(null)}).catch(e=>setError(readError(e)))}><RefreshCw size={15}/> Atualizar</button>
          <span className={'pill '+(cashBelongsToOperator?'pillgreen':'pillgray')}>{cash?<Unlock size={16}/>:<Lock size={16}/>} Caixa {cashBelongsToOperator?'aberto':cash?'ocupado':'fechado'}</span>
        </div>
      </header>
      <div className="mainbody">{import.meta.env.DEV&&<details className="stitch-safety"><summary><AlertTriangle size={14}/> Ambiente de testes — operações gravam dados reais</summary><p>Finalize vendas e pagamentos somente após conferir os valores. Teste em banco de homologação antes de utilizar no atendimento real.</p></details>}{error&&<div className="errorline fofuxos-feedback"><AlertTriangle size={18}/><span>{error}</span><button onClick={()=>setError('')}><X size={18}/></button></div>}{notice&&<div className="notice fofuxos-feedback"><CheckCircle2 size={18}/><span>{notice}</span><button onClick={()=>setNotice('')}><X size={18}/></button></div>}
  {page==='banho'&&<BathBoard key={cash?.id ?? 'sem-caixa'} terminalCode={terminalCode} canOperate={cashBelongsToOperator} canCreateCustomer={can('customers.create')} canCreatePet={can('pets.create')} onGoDeliveries={()=>setPage('entregas')}/>}
  {page==='entregas'&&<DeliveriesBoard key={cash?.id ?? 'sem-caixa'} canSell={can('pos.sell')} cashReady={cashBelongsToOperator} terminalCode={terminalCode} shift={cash?.shift} defaultDriverName={cash?.defaultDriverName} afterPayment={async()=>{await refreshCash()}} />}
    {page==='venda'&&<div className="salesgrid stitch-salesgrid">
    <section className="leftpane panel panelsearch stitch-catalog">
      <div className="stitch-pos-search"><Search size={20}/><input ref={productSearchRef} autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar por nome, código ou código de barras (F2)..." aria-label="Pesquisar produtos"/><span className="search-key"><Keyboard size={13}/> F2</span></div>
      <div className="stitch-categories" aria-label="Filtrar produtos por grupos">
        <button className={attendanceGroupId===null?'active':''} type="button" onClick={()=>setAttendanceGroupId(null)}>Todos</button>
        {attendanceGroups.map(g=><button key={g.id} type="button" className={attendanceGroupId===g.id?'active':''} onClick={()=>setAttendanceGroupId(g.id)}><AttendanceIcon icon={g.icon} size={15}/>{g.name}</button>)}
        <button className="stitch-category-refresh" title="Atualizar grupos" type="button" disabled={groupsLoading} onClick={()=>void refreshAttendanceGroups()}><RefreshCw size={15} className={groupsLoading?'spin':''}/></button>
      </div>
      {groupsError&&<p className="attendance-error">Falha ao carregar grupos: {groupsError}. A busca continua disponível.</p>}
      {readyVisits.filter(v=>v.id!==attachedBath?.id).length>0&&<section className="stitch-ready" aria-label="Pets prontos para o caixa">
        <div className="stitch-ready-heading"><strong><Droplets size={18}/> Banho e Tosa Prontos ({readyVisits.filter(v=>v.id!==attachedBath?.id).length})</strong><small>Clique para incluir no carrinho</small></div>
        <div className="stitch-ready-grid">{readyVisits.filter(v=>v.id!==attachedBath?.id).map(visit=><button key={visit.id} type="button" className="stitch-ready-pet" disabled={!cashBelongsToOperator||!!pending} onClick={()=>attachVisit(visit)}><span className="stitch-ready-avatar"><PawPrint size={23}/></span><span className="stitch-ready-copy"><strong>{visit.pet.name}</strong><small>{visit.pet.customer.name} · {visit.lines.map(l=>l.name).join(' + ')}</small></span><span className="stitch-ready-price">+ {money(visit.lines.reduce((total,l)=>total+Number(l.unitPrice),0))}</span></button>)}</div>
      </section>}
      <div className="stitch-products-heading"><h3>{attendanceGroupId ? attendanceGroups.find(g=>g.id===attendanceGroupId)?.name || 'Produtos do grupo':'Produtos disponíveis'}</h3><span>{search.trim() ? `${products.length} encontrados` : 'Clique para adicionar'}</span></div>
      <div className="stitch-products-grid">
        {(search.trim()?products:attendanceGroupId?attendanceGroups.find(g=>g.id===attendanceGroupId)?.products||[]:products).map(p=><button className="stitch-product" type="button" key={p.id} disabled={!cashBelongsToOperator||!!pending} onClick={()=>p.saleType==='WEIGHT'?(setWeightProduct(p),setWeight('0,500')):addItem(p)}>
          <span className="stitch-product-icon"><AttendanceIcon icon={p.saleType==='WEIGHT'?'shapes':'paw-print'} size={23}/></span>
          <span className="stitch-product-copy"><small>Cód. {p.code}{p.controlStock?` · Est: ${fmt(Number(p.currentStock))}`:''}</small><strong>{p.name}</strong><span className="stitch-product-foot"><b>{money(p.salePrice)}</b><span><Plus size={14}/> Adicionar</span></span></span>
        </button>)}
        {(!search.trim()&&!attendanceGroupId&&products.length===0||search.trim()&&products.length===0||attendanceGroupId&&!search.trim()&&!(attendanceGroups.find(g=>g.id===attendanceGroupId)?.products.length))&&<div className="attendance-empty">Nenhum produto disponível nesta seleção. Confira o cadastro ou tente outra pesquisa.</div>}
      </div>
    </section>
    <section className="rightpane panel stitch-checkout">
      <div className="stitch-cart-heading"><strong><ShoppingCart size={19}/> Carrinho Atual <span>{cart.length} {cart.length===1?'item':'itens'}</span></strong><button className="stitch-cancel" disabled={!!pending||!cart.length} onClick={()=>{setCart([]);setAttachedBath(null)}}><Trash2 size={15}/> Cancelar</button></div>
      <div className="bath-checkout-tools stitch-bath-checkout"><button className="bath-btn bath-outline" disabled={!cashBelongsToOperator||!!pending} onClick={()=>void loadReady()}><PawPrint size={16}/> Consultar banhos prontos</button>{attachedBath&&<div className="bath-attached"><strong>🐾 {attachedBath.pet.name} — {attachedBath.pet.customer.name}</strong><button disabled={!!pending} onClick={detachVisit}>Remover</button></div>}{showReady&&<div className="bath-checkout-picker"><div className="bath-checkout-head"><b>Pets prontos</b><button onClick={()=>setShowReady(false)}><X size={16}/></button></div>{readyVisits.map(visit=><button className="bath-ready-item" key={visit.id} onClick={()=>attachVisit(visit)}><strong>{visit.pet.name}</strong><small>{visit.pet.customer.name} · {visit.lines.map(l=>l.name).join(', ')}</small><b>{money(visit.lines.reduce((t,l)=>t+Number(l.unitPrice),0))}</b></button>)}{!readyVisits.length&&<p>Nenhum pet aguardando pagamento.</p>}</div>}</div>
      <div className="cart stitch-cart-list">{cart.length===0?<div className="empty"><ShoppingCart size={36}/><h3>Carrinho vazio</h3><p>Selecione produtos ou banhos prontos.</p></div>:cart.map(x=><div className={`cartitem stitch-cart-item${attachedBath?.lines.some(l=>l.productId===x.product.id)?' service-item':''}`} key={x.product.id}>
        <div className="carttop"><div><strong>{x.product.name}</strong><small>{money(x.product.salePrice)} / {x.product.unit}</small></div><button className="remove" aria-label={`Remover ${x.product.name}`} disabled={!!pending||!!attachedBath?.lines.some(l=>l.productId===x.product.id)} onClick={()=>setCart(v=>v.filter(a=>a.product.id!==x.product.id))}><Trash2 size={16}/></button></div>
        <div className="cartbottom"><div className="qty">{x.product.saleType==='UNIT'?<><button aria-label={`Diminuir ${x.product.name}`} disabled={!!pending||!!attachedBath?.lines.some(l=>l.productId===x.product.id)} onClick={()=>editQuantity(x.product.id,-1)}><Minus size={14}/></button><strong>{x.quantity}</strong><button aria-label={`Aumentar ${x.product.name}`} disabled={!!pending||!!attachedBath?.lines.some(l=>l.productId===x.product.id)} onClick={()=>editQuantity(x.product.id,1)}><Plus size={14}/></button></>:<span>{fmt(x.quantity)} kg</span>}</div><strong>{money(calculateItem(x))}</strong></div>
      </div>)}</div>
      <div className="stitch-grand-total"><span>TOTAL A PAGAR</span><strong>{money(total)}</strong></div>
      <div className="payment stitch-payment"><span>Forma de pagamento</span><div className="paymentbuttons">{paymentMethods.map(p=><button key={p.id} disabled={!!pending} className={payment===p.id?'selected':''} onClick={()=>setPayment(p.id)}>{p.id==='PIX'?<QrCode size={18}/>:p.id==='CASH'?<Banknote size={18}/>:<CreditCard size={18}/>} {p.label}</button>)}</div>
        {payment==='CASH'&&<div className="stitch-cash-received"><label>Valor recebido (R$)<input inputMode="decimal" disabled={!!pending} value={received} onChange={e=>setReceived(e.target.value)} placeholder="Ex.: 100,00"/></label><button type="button" disabled={!!pending} onClick={()=>setReceived(total.toFixed(2).replace('.',','))}>Valor exato</button><div className="stitch-cash-change"><span>Troco ao cliente</span><strong>{money(Math.max(0,Number(decimal(received)||0)-total))}</strong></div></div>}
      </div>
      <div className="total stitch-finalize"><button className="primary" disabled={!cashBelongsToOperator||!cart.length||busy||!can('pos.sell')} onClick={requestFinalize}>{busy?<LoaderCircle size={18} className="spin"/>:<CheckCircle2 size={18}/>} {pending?'Reenviar mesma venda':'RECEBER PAGAMENTO'}</button><small>Totais e estoque validados pela API na confirmação.</small>{lastSale&&<small>Última venda confirmada: #{lastSale.number}</small>}</div>
    </section>
  </div>}
  {page==='caixa'&&<CashControl cash={cash} terminalCode={terminalCode} ownsCash={cashBelongsToOperator} busy={busy} pending={!!pending} cartCount={cart.length} can={can} onAction={setCashModal} onRefreshCash={refreshCash} onError={setError}/>}
</div></main>
  <PosConfirmDialog open={saleConfirmOpen} dark={desktopDark} title="Confirmar recebimento" summary={`Total da venda: ${money(total)}`} description={`Forma de pagamento: ${paymentMethods.find(p=>p.id===payment)?.label ?? payment}. Confira os itens e o valor antes de continuar.`} warning="Esta ação registra uma venda real, o pagamento e as movimentações de estoque. Para Pix ou cartão, confirme que o valor foi efetivamente recebido." confirmText="Confirmar e registrar venda" onCancel={()=>setSaleConfirmOpen(false)} onConfirm={()=>{setSaleConfirmOpen(false);void finalize()}} />
  {cashLoginAlert && <div className="overlay cash-login-overlay" role="presentation">
    <div className="modal cash-login-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cash-login-title" aria-describedby="cash-login-message">
      <div className="cash-login-dialog-icon"><Wallet size={28}/></div>
      <h2 id="cash-login-title">{cashLoginAlert === 'closed' ? 'Abra seu caixa para comecar' : 'Caixa aberto por outro usuario'}</h2>
      <p id="cash-login-message">{cashLoginAlert === 'closed'
        ? `${operator.name}, seu login foi realizado, mas voce ainda nao tem um caixa aberto neste terminal (${terminalCode}). Para realizar vendas e movimentacoes, abra o caixa primeiro.`
        : `O terminal ${terminalCode} ja tem um caixa aberto por ${cash?.openedBy?.name || 'outro operador'}. Entre com o usuario responsavel para fechar o caixa atual antes de abrir o seu.`}</p>
      {cashLoginAlert === 'closed' && !can('pos.open') && <p className="cash-login-warning">Seu perfil nao tem permissao para abrir caixa. Solicite acesso ao administrador.</p>}
      <div className="modalbuttons cash-login-actions">
        <button type="button" className="secondary" onClick={()=>void logout()}><LogOut size={16}/> Sair</button>
        {cashLoginAlert === 'closed' ? <button type="button" className="primary" disabled={!can('pos.open')} onClick={()=>{setCashLoginAlert(null);setPage('caixa');setCashModal('open')}}><Unlock size={17}/> Abrir caixa agora</button> :
          <button type="button" className="primary" onClick={()=>void refreshCash().then(current=>{if (!current) setCashLoginAlert('closed');else if (current.openedById === operator.id) {setCashLoginAlert(null);setPage('venda')} else setCashLoginAlert('another-operator')}).catch(e=>setError(readError(e)))}><RefreshCw size={16}/> Verificar novamente</button>}
      </div>
    </div>
  </div>}
  {weightProduct&&<div className="overlay"><div className="modal"><div className="modaltitle"><Scale size={23}/><h3>Venda por peso</h3></div><p>{weightProduct.name}</p><label>Peso em kg</label><input value={weight} autoFocus onChange={e=>setWeight(e.target.value)} placeholder="Ex.: 2,350"/><div className="modalbuttons"><button className="secondary" onClick={()=>setWeightProduct(null)}>Cancelar</button><button className="primary" onClick={saveWeight}>Adicionar ao carrinho</button></div></div></div>}
  {cashModal&&<div className="overlay"><div className="modal"><div className="modaltitle"><Wallet size={23}/><h3>{cashModal==='open'?'Abrir caixa':cashModal==='close'?'Fechar caixa':cashModal==='supply'?'Registrar suprimento':'Registrar sangria'}</h3></div>{cashModal==='open'?<div className="cash-opening-fields">
      <label htmlFor="cash-opening-amount">Valor inicial em dinheiro (R$)</label>
      <input id="cash-opening-amount" inputMode="decimal" value={opening} onChange={e=>setOpening(e.target.value)}/>
      <fieldset className="cash-opening-shifts">
        <legend>Turno do caixa</legend>
        <div>
          <label className={openingShift==='MORNING'?'is-selected':''}><input type="radio" name="cash-shift" value="MORNING" checked={openingShift==='MORNING'} onChange={()=>setOpeningShift('MORNING')}/><Sun size={19}/> Manhã</label>
          <label className={openingShift==='AFTERNOON'?'is-selected':''}><input type="radio" name="cash-shift" value="AFTERNOON" checked={openingShift==='AFTERNOON'} onChange={()=>setOpeningShift('AFTERNOON')}/><Sun size={19}/> Tarde</label>
        </div>
      </fieldset>
      <label htmlFor="cash-opening-driver">Entregador padrão do turno (opcional)</label>
      <input id="cash-opening-driver" value={openingDriver} maxLength={120} onChange={e=>setOpeningDriver(e.target.value)} placeholder="Nome do entregador"/>
      <small>O nome será preenchido automaticamente nas novas entregas deste caixa e poderá ser alterado em cada pedido.</small>
    </div>:cashModal==='close'?<><p>Conferência do dinheiro físico: Pix e cartão não entram no valor contado.</p>{closeChecking&&<p className="cash-closing-check">Verificando atendimentos e entregas pendentes...</p>}{closeBlockers.length>0&&<div className="cash-closing-blockers" role="alert"><strong>Fechamento bloqueado:</strong><ul>{closeBlockers.map((item,index)=><li key={index}>{item}</li>)}</ul><small>Conclua os atendimentos, confirme as entregas e registre os pagamentos para liberar o fechamento.</small></div>}<div className="cash-hub-close-summary"><span>Dinheiro esperado</span><strong>{money(cash?.summary?.expectedCash||'0')}</strong><span>Diferença da contagem</span><strong className={Number(decimal(closeAmount||'0'))-Number(cash?.summary?.expectedCash||0)<0?'cash-hub-negative':''}>{validMoney(closeAmount)?money(Number(decimal(closeAmount))-Number(cash?.summary?.expectedCash||0)):'—'}</strong></div><label>Dinheiro contado na gaveta (R$)</label><input inputMode="decimal" value={closeAmount} onChange={e=>setCloseAmount(e.target.value)}/><label>Observação do fechamento (opcional)</label><input value={closeNotes} onChange={e=>setCloseNotes(e.target.value)} placeholder="Ex.: Conferido com o gerente"/></>:<><p>{cashModal==='supply'?'Entrada de dinheiro na gaveta. Não é uma venda.':'Retirada de dinheiro da gaveta. Não reduz o faturamento.'}</p><label>Valor (R$)</label><input inputMode="decimal" value={movementAmount} onChange={e=>setMovementAmount(e.target.value)}/><label>Motivo</label><input value={movementReason} onChange={e=>setMovementReason(e.target.value)}/></>}<div className="modalbuttons"><button className="secondary" disabled={busy} onClick={()=>setCashModal(null)}>Cancelar</button><button className="primary" disabled={busy||(cashModal==='open'&&!openingShift)||(cashModal==='close'&&(closeChecking||closeBlockers.length>0))} onClick={()=>void cashAction()}>{busy?'Processando...':'Confirmar'}</button></div></div></div>}
  </div>
}
