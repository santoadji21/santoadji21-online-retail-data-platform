import { Route, Routes } from 'react-router-dom'
import { Overview } from '../pages/Overview'
import { PipelineDq } from '../pages/PipelineDq'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { Layout } from './Layout'

export function App() {
  return (
    <ErrorBoundary>
      <Routes>
      <Route element={<Layout />}>
        <Route index element={<Overview />} />
        <Route path="pipeline" element={<PipelineDq />} />
      </Route>
      </Routes>
    </ErrorBoundary>
  )
}
