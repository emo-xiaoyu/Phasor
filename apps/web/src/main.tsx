import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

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
      {miniHudMode ? (
        <Suspense fallback={null}>
          <MiniHudWindowApp />
        </Suspense>
      ) : (
        <App />
      )}
    </ErrorBoundary>
  </StrictMode>
);
