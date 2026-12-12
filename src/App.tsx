import HomePage from './HomePage';
import BenchPage from './bench/BenchPage.tsx';
import LabPage from './lab/LabPage.tsx';
import { useHashRoute } from './lab/useHashRoute.ts';

/** Enrutado por hash (ADR-0002): `#/lab` y `#/bench` son bancos de desarrollo; el resto = portada con el sondeo M0. */
export default function App() {
  const route = useHashRoute();
  return route === 'lab' ? <LabPage /> : route === 'bench' ? <BenchPage /> : <HomePage />;
}
