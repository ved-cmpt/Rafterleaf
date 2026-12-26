import '@fontsource-variable/red-hat-display/wght.css';
import '@fontsource-variable/red-hat-text/wght.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/base.css';
import './styles/parts.css';
import './styles/frame.css';
import './styles/search.css';
import './styles/timeline.css';
import './styles/source.css';
import './styles/live.css';
import './styles/landing.css';
import './styles/runs.css';
import './styles/orders.css';
import './styles/order.css';
import './styles/overview.css';
import './styles/review.css';
import './styles/deliveries.css';
import './styles/history.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
