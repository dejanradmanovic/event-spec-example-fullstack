import { Client, ValidationHook, type Provider } from '@dejanradmanovic/event-spec-api';
import { EventSpecProvider } from '@dejanradmanovic/event-spec-provider';
import {
  EventSpec,
  destinationProviders,
  schemaLookup,
  type PageViewedPage,
} from '@tasklight/analytics-web';
import { createContext, use, useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router';

const ANONYMOUS_ID = 'tasklight.anonymous_id';

/** Identifies this browser until someone signs in, and joins the two when they do. */
export function anonymousId(): string {
  let id = localStorage.getItem(ANONYMOUS_ID);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(ANONYMOUS_ID, id);
  }
  return id;
}

export class Analytics {
  private readonly client: Client;
  private readonly events: EventSpec;

  constructor(provider: Provider) {
    this.client = new Client({
      namedProviders: destinationProviders({ relay: provider }),
      hooks: [new ValidationHook(schemaLookup)],
    });
    this.events = new EventSpec(this.client);
    this.setUser(undefined);
  }

  /** Sends an event in the background. A failure is logged and never reaches the page. */
  send(call: (events: EventSpec) => Promise<void>): void {
    call(this.events).catch((err: unknown) => console.warn('analytics event not sent', err));
  }

  setUser(userId: string | undefined): void {
    this.client.setContext({
      userId,
      anonymousId: anonymousId(),
      attributes: { locale: navigator.language },
    });
  }

  /** After signing out: the next person on this browser is someone new. */
  reset(): void {
    localStorage.removeItem(ANONYMOUS_ID);
    this.setUser(undefined);
  }
}

export function browserAnalytics(): Analytics {
  return new Analytics(
    new EventSpecProvider({
      baseURL: `${window.location.origin}/events`,
      // The API adds the real key when it forwards the event, so none is in the bundle.
      apiKey: 'added-by-the-api',
      source: 'web',
    }),
  );
}

const AnalyticsContext = createContext<Analytics | null>(null);

export function AnalyticsProvider(props: { analytics: Analytics; children: ReactNode }) {
  return <AnalyticsContext value={props.analytics}>{props.children}</AnalyticsContext>;
}

export function useAnalytics(): Analytics {
  const analytics = use(AnalyticsContext);
  if (!analytics) throw new Error('useAnalytics needs an AnalyticsProvider above it');
  return analytics;
}

const PAGES: Record<string, PageViewedPage> = { '/': 'home', '/signup': 'signup', '/tasks': 'tasks' };

/** Sends a page view for each navigation. Render it once, inside the router. */
export function PageViews() {
  const analytics = useAnalytics();
  const { key, pathname } = useLocation();
  // StrictMode runs effects twice in development, but keeps refs, so each visit is sent once.
  const sent = useRef<string>(undefined);

  useEffect(() => {
    if (sent.current === key) return;
    sent.current = key;
    analytics.send((events) =>
      events.pageViewed({ page: PAGES[pathname] ?? 'not_found', path: pathname }),
    );
  }, [analytics, key, pathname]);

  return null;
}
