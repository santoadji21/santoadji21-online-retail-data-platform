import { Route, Routes } from 'react-router-dom'
import { Overview } from '../pages/Overview'
import { PipelineDq } from '../pages/PipelineDq'
import { Layout } from './Layout'

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Overview />} />
        <Route path="pipeline" element={<PipelineDq />} />
      </Route>
    </Routes>
  )
}
