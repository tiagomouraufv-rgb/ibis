import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { seedIfNeeded } from './seed';
import { nuvem } from './nuvem';
import './styles.css';

registerSW({ immediate: true });
seedIfNeeded().catch((e) => console.error(e)).finally(() => {
  void nuvem.iniciar();
  createRoot(document.getElementById('root')!).render(
    <StrictMode><HashRouter><App /></HashRouter></StrictMode>,
  );
});
