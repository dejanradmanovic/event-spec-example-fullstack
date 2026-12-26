import { NoopProvider, type TrackMessage } from '@dejanradmanovic/event-spec-api';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, test } from 'vitest';
import { Analytics, AnalyticsProvider } from '../src/analytics';
import { App } from '../src/App';

class RecordingProvider extends NoopProvider {
  readonly pages: TrackMessage[] = [];
  override async track(message: TrackMessage) {
    if (message.eventName === 'Page Viewed') this.pages.push(message);
  }
}

function renderApp(provider: RecordingProvider) {
  const analytics = new Analytics(provider);
  render(
    <StrictMode>
      <AnalyticsProvider analytics={analytics}>
        <MemoryRouter>
          <App initialUser={undefined} />
        </MemoryRouter>
      </AnalyticsProvider>
    </StrictMode>,
  );
  return analytics;
}

const paths = (provider: RecordingProvider) => provider.pages.map((page) => page.properties.path);
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

test('each navigation sends one page view, under StrictMode too', async () => {
  const provider = new RecordingProvider();
  renderApp(provider);
  await settle();
  expect(paths(provider)).toEqual(['/']);

  fireEvent.click(screen.getByText('Get started'));
  await waitFor(() => expect(paths(provider)).toEqual(['/', '/signup']));
  fireEvent.click(screen.getByText('Tasklight'));
  await waitFor(() => expect(paths(provider)).toEqual(['/', '/signup', '/']));
  await settle();
  expect(provider.pages).toHaveLength(3);
});

test('a visitor keeps their anonymous ID until they sign out', async () => {
  const provider = new RecordingProvider();
  const analytics = renderApp(provider);
  const view = () => analytics.send((events) => events.pageViewed({ page: 'home', path: '/' }));
  await settle();
  analytics.setUser('user-1');
  view();
  await settle();
  analytics.reset();
  view();
  await settle();

  const [visit, signedIn, afterSignOut] = provider.pages;
  expect(visit!.userId).toBeFalsy();
  expect(signedIn).toMatchObject({ userId: 'user-1', anonymousId: visit!.anonymousId });
  expect(afterSignOut!.userId).toBeFalsy();
  expect(afterSignOut!.anonymousId).not.toBe(visit!.anonymousId);
});
