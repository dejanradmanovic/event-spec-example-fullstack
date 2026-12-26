import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { AnalyticsProvider, browserAnalytics } from './analytics';
import { api } from './api';
import { App } from './App';
import './styles.css';
import { startTelemetry } from './telemetry';

startTelemetry();
const analytics = browserAnalytics();

// Known before the first page view, so a returning user's visit is theirs from the start.
const user = await api.me().catch(() => undefined);
analytics.setUser(user?.id);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AnalyticsProvider analytics={analytics}>
      <BrowserRouter>
        <App initialUser={user} />
      </BrowserRouter>
    </AnalyticsProvider>
  </StrictMode>,
);
