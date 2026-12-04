import api from './api'

export interface GeneralFinanceReport {
  period: { start: string; end: string }
  sales: { gross: string; discounts: string; net: string; count: number }
  receipts: { pdv: string; financial: string; total: string }
  receivables: { openDue: string; count: number }
  payables: { openDue: string; paid: string; count: number }
  cashFlow: { net: string }
  notes: string[]
}

export async function fetchFinanceGeneralReport(start: string, end: string): Promise<GeneralFinanceReport> {
  const response = await api.get<GeneralFinanceReport>('/finance/general-report', {
    params: { start, end },
    timeout: 60000,
  })
  return response.data
}
