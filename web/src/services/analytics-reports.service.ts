import api from './api'
import type { CashShiftFilter } from '../types/reports'

export type ReportKind =
  | 'sales' | 'payments' | 'ticket' | 'cash' | 'operators'
  | 'delivery-discounts' | 'customers-products' | 'categories'
  | 'costs' | 'courtesies' | 'roles' | 'weighted-products'
  | 'bath' | 'deliveries'

export type Cell = string | number | null
export type ReportColumn = { key: string; label: string; format?: 'money' | 'number' | 'date' | 'quantity' | 'percent' }
export type ReportKpi = { label: string; value: number; format?: 'money' | 'number' | 'percent' }
export interface AnalyticsReport {
  kind: ReportKind
  title: string
  description: string
  rows: Record<string, Cell>[]
  columns: ReportColumn[]
  kpis: ReportKpi[]
  notes: string[]
  count: number
}
export type AnalyticsFilters = { start: string; end: string; terminal?: string; operatorId?: string; shift?: CashShiftFilter }

export async function fetchReportOperators() {
  const { data } = await api.get<{ id: string; name: string }[]>('/analytics-reports/operators/list')
  return data
}

export async function fetchAnalyticsReport(kind: ReportKind, filters: AnalyticsFilters) {
  const { data } = await api.get<AnalyticsReport>(`/analytics-reports/${kind}`, { params: filters, timeout: 60000 })
  return data
}

export const reportGroups: { label: string; items: { kind: ReportKind; title: string; description: string }[] }[] = [
  { label: 'Faturamento · Vendas', items: [
    { kind: 'sales', title: 'Vendas realizadas', description: 'Detalhes e origem de cada venda' },
    { kind: 'payments', title: 'Tipo de recebimento', description: 'Dinheiro, Pix, cartões e outros' },
    { kind: 'ticket', title: 'Ticket médio', description: 'Evolução por dia' },
    { kind: 'operators', title: 'Por operador', description: 'Desempenho de cada funcionário' },
    { kind: 'delivery-discounts', title: 'Descontos delivery', description: 'Descontos em entregas' },
    { kind: 'courtesies', title: 'Cortesias', description: 'Descontos integrais registrados' },
    { kind: 'roles', title: 'Por cargo / perfil', description: 'Perfil atual do operador' },
  ] },
  { label: 'Caixa', items: [
    { kind: 'cash', title: 'Caixa por turno', description: 'Manhã e tarde, entregadores, vendas e fechamento' },
  ] },
  { label: 'Produtos e clientes', items: [
    { kind: 'customers-products', title: 'Por cliente / produto', description: 'Itens de cada venda' },
    { kind: 'categories', title: 'Grupo / categoria', description: 'Mercadorias e serviços por categoria' },
    { kind: 'weighted-products', title: 'Produto balança', description: 'Produtos vendidos por peso' },
    { kind: 'costs', title: 'Custos estimados', description: 'Baseados no custo atual do cadastro' },
  ] },
  { label: 'Atendimentos', items: [
    { kind: 'bath', title: 'Banho e tosa', description: 'Pets, serviços e atendimentos' },
    { kind: 'deliveries', title: 'Entregas e recebimentos', description: 'Pedidos, saídas e pagamentos' },
  ] },
]
