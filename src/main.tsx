import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isSecure =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (isSecure) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', {scope: '/'})
        .catch(() => {
          // Silently ignore registration issues on restricted preview contexts
        });
    });
  }
}

createRoot(document.getElementById('root')!).render(<App />);
