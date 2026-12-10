import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage';
import { AnalogTrainerPage } from './simulators/analog-trainer';
import { IcTrainerPage } from './simulators/ic-trainer';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/ic-trainer" element={<IcTrainerPage />} />
        <Route path="/analog-trainer" element={<AnalogTrainerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
