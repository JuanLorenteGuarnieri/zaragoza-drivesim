import HomePage from './HomePage';
import BenchPage from './bench/BenchPage.tsx';
import ExamPage from './exam/ExamPage.tsx';
import HistoryPage from './history/HistoryPage.tsx';
import LabPage from './lab/LabPage.tsx';
import { useHashRoute } from './lab/useHashRoute.ts';
import PracticePage from './practice/PracticePage.tsx';

/** Enrutado por hash (ADR-0002): `#/exam`, `#/practice` y `#/history` son los modos de la Fase 6; `#/lab` y `#/bench` son bancos de desarrollo; el resto = portada. */
export default function App() {
  const route = useHashRoute();
  return route === 'lab' ? <LabPage /> : route === 'bench' ? <BenchPage /> : route === 'exam' ? <ExamPage /> : route === 'practice' ? <PracticePage /> : route === 'history' ? <HistoryPage /> : <HomePage />;
}
