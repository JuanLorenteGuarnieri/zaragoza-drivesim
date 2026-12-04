import HomePage from './HomePage';
import LabPage from './lab/LabPage.tsx';
import { useHashRoute } from './lab/useHashRoute.ts';

/** Enrutado por hash (ADR-0002): `#/lab` = banco de pruebas; el resto = portada con el sondeo M0. */
export default function App() {
  return useHashRoute() === 'lab' ? <LabPage /> : <HomePage />;
}
