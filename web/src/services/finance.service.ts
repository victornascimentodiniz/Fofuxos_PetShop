import api from './api'

export type FinanceType = 'PAYABLE' | 'RECEIVABLE'
export type FinanceStatus = 'OPEN' | 'PAID' | 'CANCELLED'
export interface FinanceEntry {
  id: string
  type: FinanceType
  status: FinanceStatus
  description: string
  category: string | null
  amount: string
  dueDate: string
  paidAt: string | null
  paymentMethod: string | null
  notes: string | null
  purchaseId: string | null
  purchase?: { number: number; supplier: { name: string } } | null
}
export interface FinanceSummaryRow {
  type: FinanceType
  status: FinanceStatus
  total: string
  count: number
}
export interface FinancePurchase {
  id: string
  number: number
  totalAmount: string
  supplier: { name: string }
}
export const financeService = {
  async list(type?: string, status?: string, page = 1) {
    const { data } = await api.get<{data: FinanceEntry[]; pagination: {page:number;total:number;totalPages:number}}>('/finance', {params:{type: type || undefined,status:status || undefined,page}})
    return data
  },
  async summary() {
    const {data} = await api.get<FinanceSummaryRow[]>('/finance/summary')
    return data
  },
  async eligiblePurchases() {
    const {data} = await api.get<FinancePurchase[]>('/finance/purchases/eligible')
    return data
  },
  async create(body: {type:FinanceType;description:string;amount:string;dueDate:string;category?:string;notes?:string}) {
    const {data} = await api.post<FinanceEntry>('/finance',body)
    return data
  },
  async fromPurchase(id:string,dueDate:string) {
    const {data} = await api.post<FinanceEntry>(`/finance/purchases/${id}/payable`,{dueDate})
    return data
  },
  async settle(id:string,paymentMethod:string) {
    const {data} = await api.post<FinanceEntry>(`/finance/${id}/settle`,{paymentMethod})
    return data
  },
  async cancel(id:string) {
    const {data} = await api.post<FinanceEntry>(`/finance/${id}/cancel`)
    return data
  },
}
