import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/cormorant-garamond';
import '@fontsource-variable/cormorant-garamond/wght-italic.css';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './App';
import { Avisos } from './ui';

document.documentElement.dataset.tema = localStorage.getItem('tema') ?? 'noche';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <Avisos><App /></Avisos>
  </StrictMode>
);
