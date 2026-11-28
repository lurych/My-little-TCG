import './index.css';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseProvider } from './firebase/FirebaseContext';
import { installGlobalStabilityHandlers } from './utils/stabilityMonitor';

installGlobalStabilityHandlers();

// In dev preview, clear any lingering production service workers so stale Workbox caches cannot hijack Vite modules
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    if (import.meta.env.DEV) {
      void navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const reg of registrations) {
          void reg.unregister();
        }
      });
    } else {
      // In production, proactively check for updated SW bundles so external users with an older
      // cached PWA immediately pick up new static card artwork manifests
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloadedForSwUpdate = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloadedForSwUpdate) return;
        reloadedForSwUpdate = true;
        window.location.reload();
      });
      void navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const reg of registrations) {
          void reg.update().catch(() => {});
        }
      });
    }
  } catch {
    // Ignore restricted iframe service worker access
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  (window as unknown as { __LOE_APP_MOUNTED__?: boolean }).__LOE_APP_MOUNTED__ = true;
  createRoot(rootEl).render(
    <ErrorBoundary scopeName="application">
      <FirebaseProvider>
        <App />
      </FirebaseProvider>
    </ErrorBoundary>
  );
}
