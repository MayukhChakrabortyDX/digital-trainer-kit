import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import { HomePage } from './pages/HomePage';

const IcTrainerPage = lazy(() =>
  import('./simulators/ic-trainer').then((m) => ({ default: m.IcTrainerPage }))
);
const AnalogTrainerPage = lazy(() =>
  import('./simulators/analog-trainer').then((m) => ({
    default: m.AnalogTrainerPage,
  }))
);

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/ic-trainer" element={<IcTrainerPage />} />
          <Route path="/analog-trainer" element={<AnalogTrainerPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      <Analytics />
    </BrowserRouter>
  );
}

export default App;
