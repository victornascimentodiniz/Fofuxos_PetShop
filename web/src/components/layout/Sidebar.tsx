import { useEffect, useMemo, useState } from 'react'
import {
  PanelLeftClose, PanelLeftOpen, Monitor,
  ChevronDown, ChevronRight,
  ChartNoAxesCombined, ReceiptText, Wallet, Users, Truck, Tag,
  ShieldCheck, Package, Layers3, Scissors, BadgeDollarSign,
  ShoppingCart, Banknote, type LucideIcon,
} from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { navigation } from '../../constants/navigation'
import { reportGroups, type ReportKind } from '../../services/analytics-reports.service'
import { useAuth } from '../../hooks/useAuth'

// Somente a navegação dos relatórios: nomes claros, ícones e links diretos.
const reportNavigation: Record<ReportKind, { label: string; icon: LucideIcon }> = {
  sales: { label: 'Vendas realizadas', icon: ShoppingCart },
  payments: { label: 'Formas de pagamento', icon: Banknote },
  ticket: { label: 'Ticket médio', icon: ChartNoAxesCombined },
  operators: { label: 'Vendas por operador', icon: Users },
  'delivery-discounts': { label: 'Descontos em entregas', icon: Tag },
  courtesies: { label: 'Cortesias', icon: BadgeDollarSign },
  roles: { label: 'Vendas por perfil', icon: ShieldCheck },
  cash: { label: 'Caixa por turno', icon: Wallet },
  'customers-products': { label: 'Vendas por cliente e produto', icon: Users },
  categories: { label: 'Vendas por categoria', icon: Layers3 },
  'weighted-products': { label: 'Produtos por peso', icon: Package },
  costs: { label: 'Custos estimados', icon: ReceiptText },
  bath: { label: 'Banho e tosa', icon: Scissors },
  deliveries: { label: 'Entregas e recebimentos', icon: Truck },
}

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  mobileOpen: boolean
  onClose: () => void
}

export default function Sidebar({ collapsed, onToggle, mobileOpen, onClose }: SidebarProps) {
  const { user } = useAuth()
  const location = useLocation()
  const userPermissions = user?.permissions ?? []
  const visibleNavigation = useMemo(() => navigation
    .map(group => ({ ...group, items: group.items.filter(item => userPermissions.includes(item.permission)) }))
    .filter(group => group.items.length > 0), [userPermissions.join('|')])

  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const requestedReport = new URLSearchParams(location.search).get('tipo')
  const activeReport = !requestedReport || requestedReport === 'overview'
    ? 'overview'
    : reportGroups.some(group => group.items.some(entry => entry.kind === requestedReport))
      ? requestedReport
      : 'sales'

  // Reabre Relatórios quando o usuário navega entre relatórios na própria página.
  useEffect(() => {
    if (location.pathname === '/relatorios') setExpanded({ RELATÓRIOS: true })
  }, [location.pathname, activeReport])

  // Mantém aberta a cascata da página atual, inclusive após recarregar a tela.
  useEffect(() => {
    const activeGroup = visibleNavigation.find(group => group.collapsible && group.items.some(
      item => location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(`${item.path}/`))
    ))
    // Accordion: ao trocar de modulo, recolhe todos os outros menus.
    setExpanded(activeGroup ? { [activeGroup.title]: true } : {})
  }, [location.pathname, visibleNavigation])

  function toggleGroup(title: string) {
    if (title === 'RELATÓRIOS' && collapsed && !mobileOpen) {
      onToggle()
      setExpanded({ [title]: true })
      return
    }
    if (collapsed && !mobileOpen) onToggle()
    // Abre apenas uma secao por vez; clicar na aberta a recolhe.
    setExpanded(prev => prev[title] ? {} : { [title]: true })
  }

  function renderReportLink(kind: ReportKind | 'overview', label: string, Icon: LucideIcon, description?: string) {
    const isActive = location.pathname === '/relatorios' && activeReport === kind
    return (
      <Link key={kind} to={`/relatorios?tipo=${encodeURIComponent(kind)}`}
        onClick={onClose} title={description ?? label}
        aria-current={isActive ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-secondary ${isActive ? 'bg-brand-primary text-white' : 'text-gray-300 hover:bg-white/10 hover:text-white'}`}>
        <Icon size={19} className="shrink-0"/>
        <span className="min-w-0 break-words">{label}</span>
      </Link>
    )
  }

  return (
    <>
      {mobileOpen && (
        <button type="button" aria-label="Fechar menu" onClick={onClose}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden" />
      )}
      <aside className={`fixed left-0 top-0 z-50 flex h-dvh flex-col bg-brand-dark text-white transition-all duration-300 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 w-64 ${collapsed ? 'lg:w-20' : 'lg:w-64'}`}>
        <div className="flex h-20 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-secondary/15">
              <img src="/fofuxos-simbolo.png" alt="Símbolo oficial Fofuxos" className="h-10 w-10 rounded-xl object-cover" />
            </div>
            <div className={collapsed ? 'lg:hidden' : ''}>
              <h1 className="text-xl font-bold text-[#E6A1C2]">Fofuxos</h1>
              <p className="text-[10px] font-semibold tracking-[0.25em] text-brand-secondary">GESTÃO</p>
            </div>
          </div>
          {!collapsed && <button type="button" onClick={onToggle} className="hidden rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white lg:block" aria-label="Recolher menu"><PanelLeftClose size={19}/></button>}
        </div>
        {collapsed && <button type="button" onClick={onToggle} className="mx-auto mt-3 hidden rounded-lg p-3 text-gray-400 hover:bg-white/10 lg:block" aria-label="Expandir menu"><PanelLeftOpen size={20}/></button>}
        <nav className="flex-1 overflow-y-auto px-3 py-5" aria-label="Menu principal">
          {visibleNavigation.map(group => {
            const GroupIcon = group.icon
            const hasActiveItem = group.items.some(item => location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(`${item.path}/`)))
            const isOpen = !!expanded[group.title]
            return (
              <div key={group.title} className="mb-2">
                {group.collapsible && (
                  <button type="button" onClick={() => toggleGroup(group.title)}
                    aria-expanded={isOpen} aria-label={`${isOpen ? 'Recolher' : 'Expandir'} ${group.title.toLowerCase()}`}
                    title={group.title}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition-colors ${hasActiveItem ? 'bg-white/10 text-white' : 'text-gray-300 hover:bg-white/10 hover:text-white'} ${collapsed ? 'lg:justify-center' : ''}`}>
                    <GroupIcon size={20} className="shrink-0 text-brand-secondary"/>
                    <span className={`flex-1 ${collapsed ? 'lg:hidden' : ''}`}>{group.title.charAt(0) + group.title.slice(1).toLocaleLowerCase('pt-BR')}</span>
                    <span className={collapsed ? 'lg:hidden' : ''}>{isOpen ? <ChevronDown size={16}/> : <ChevronRight size={16}/>}</span>
                  </button>
                )}
                {(!group.collapsible || isOpen) && (
                  <div className={group.collapsible ? `mt-1 space-y-1 border-l border-white/10 pl-2 ${collapsed ? 'lg:border-l-0 lg:pl-0' : 'ml-5'}` : 'space-y-1'}>
                    {group.items.map(item => {
                      const Icon = item.icon
                      return <div key={item.path}>
                        {group.title === 'RELATÓRIOS' && item.path === '/relatorios' ? (
                          <div className={`space-y-1 ${collapsed ? 'lg:hidden' : ''}`}>
                            {renderReportLink('overview', 'Faturamento geral', ChartNoAxesCombined, 'Indicadores gerais do faturamento')}
                            {reportGroups.map(reportGroup => (
                              <div key={reportGroup.label} role="group"
                                aria-label={reportGroup.label === 'Faturamento · Vendas' ? 'Vendas' : reportGroup.label}
                                className="space-y-1">
                                <div className="px-3 pb-1 pt-3 text-xs font-semibold text-gray-400">
                                  {reportGroup.label === 'Faturamento · Vendas' ? 'Vendas' : reportGroup.label}
                                </div>
                                {reportGroup.items.map(entry => {
                                  const report = reportNavigation[entry.kind]
                                  return renderReportLink(entry.kind, report.label, report.icon, entry.description)
                                })}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <NavLink to={item.path} end={item.path === '/'} onClick={onClose} title={item.label} aria-label={item.label}
                            className={({isActive}) => `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${collapsed ? 'lg:justify-center' : ''} ${isActive ? 'bg-brand-primary text-white' : 'text-gray-300 hover:bg-white/10 hover:text-white'}`}>
                            <Icon size={19} className="shrink-0"/>
                            <span className={collapsed ? 'lg:hidden' : ''}>{item.label}</span>
                          </NavLink>
                        )}
                      </div>
                    })}
                  </div>
                )}
              </div>
            )
          })}
          {visibleNavigation.length === 0 && <p className={`rounded-xl bg-white/5 p-3 text-xs leading-relaxed text-gray-300 ${collapsed ? 'lg:hidden' : ''}`}>Nenhum módulo disponível para o seu perfil.</p>}
        </nav>
        <div className="shrink-0 border-t border-white/10 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 p-3">
            <Monitor size={22} className="shrink-0 text-brand-secondary"/>
            <div className={collapsed ? 'lg:hidden' : ''}>
              <p className="text-xs font-medium text-gray-200">Ambiente local</p>
              <p className="mt-1 text-[10px] text-gray-400">Versão 0.1.0</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  )
}
