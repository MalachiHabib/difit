import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { HotkeysProvider } from 'react-hotkeys-hook';

import App from './App';
import './styles/global.css';

// Left out of every production build, code and all.
const WhatsNew =
  import.meta.env.MODE === 'development' ? lazy(() => import('./dev/WhatsNew')) : null;

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found');
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <HotkeysProvider initiallyActiveScopes={['navigation']}>
      <App />
      {WhatsNew && (
        <Suspense fallback={null}>
          <WhatsNew />
        </Suspense>
      )}
    </HotkeysProvider>
  </React.StrictMode>,
);
