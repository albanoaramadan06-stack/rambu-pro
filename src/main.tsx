import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isSecure =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  if (isSecure) {
    const registerSw = () => {
      navigator.serviceWorker
        .register('/sw.js', {scope: '/'})
        .catch((err) => {
          console.warn('Service worker registration failed:', err);
        });
    };

    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, {once: true});
    }
  }
}

createRoot(document.getElementById('root')!).render(<App />);
