import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

const App = lazy(() => import('./App').then((m) => ({ default: m.App })));
const MiniHudWindowApp = lazy(() =>
  import('./components/mini-hud/MiniHudWindowApp').then((m) => ({ default: m.MiniHudWindowApp }))
);

function isMiniHudMode(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get('mode') === 'mini-hud' || window.location.hash === '#/mini-hud';
}

const miniHudMode = isMiniHudMode();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scope="app">
      <Suspense fallback={null}>{miniHudMode ? <MiniHudWindowApp /> : <App />}</Suspense>
    </ErrorBoundary>
  </StrictMode>
);
