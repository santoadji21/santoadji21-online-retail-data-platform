import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { Analytics } from '../pages/Analytics'
import { Calendar } from '../pages/Calendar'
import { Catalog } from '../pages/Catalog'
import { Countries } from '../pages/Countries'
import { Customers } from '../pages/Customers'
import { Docs } from '../pages/Docs'
import { Overview } from '../pages/Overview'
import { Products } from '../pages/Products'
import { PipelineDq } from '../pages/PipelineDq'
import { Layout } from './Layout'

/** Tautan lama /insight dialihkan ke /analytics dengan query string dan hash dipertahankan. */
function InsightRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: '/analytics', search, hash }} replace />
}

export function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Overview />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="products" element={<Products />} />
          <Route path="countries" element={<Countries />} />
          <Route path="docs/*" element={<Docs />} />
          <Route path="insight" element={<InsightRedirect />} />
          <Route path="customers" element={<Customers />} />
          <Route path="pipeline" element={<PipelineDq />} />
          <Route path="catalog" element={<Catalog />} />
          <Route path="calendar" element={<Calendar />} />
        </Route>
      </Routes>
    </ErrorBoundary>
  )
}
