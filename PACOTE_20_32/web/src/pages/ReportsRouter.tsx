import { useSearchParams } from 'react-router-dom'
import AnalyticsReports from './AnalyticsReports'
import RevenueOverview from './RevenueOverview'

export default function ReportsRouter() {
  const [searchParams] = useSearchParams()
  return !searchParams.get('tipo') || searchParams.get('tipo') === 'overview'
    ? <RevenueOverview />
    : <AnalyticsReports />
}
