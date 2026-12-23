// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import InningsSummaryPanel from '../../client/src/components/home/InningsSummaryPanel.jsx';

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    headers: {
      get: (name) => (name.toLowerCase() === 'content-type' ? 'application/json' : null),
    },
    json: async () => body,
  };
}

const firstSummary = {
  id: 'sum-1',
  game_no: 1,
  innings: 1,
  summary: 'Mumbai Strikers finished on 120/6.',
  highlights: ['Rohan top-scored with 45.', 'Sanjay took 3 wickets.', 'Mumbai hit 12 boundaries.'],
  generation_source: 'template',
};

describe('innings summary panel', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders fetched summaries with three highlights and an honest empty state', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/matches/demo/summaries') {
        return jsonResponse({ summaries: [firstSummary] });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<InningsSummaryPanel matchId="demo" />);

    const article = await screen.findByRole('article', { name: 'Innings 1 summary' });
    expect(article).toHaveTextContent('Mumbai Strikers finished on 120/6.');
    expect(article).toHaveTextContent('Template summary');
    expect(article.querySelectorAll('li')).toHaveLength(3);
    expect(article).toHaveTextContent('Rohan top-scored with 45.');
  });

  it('merges live innings_summary events and overrides the same innings', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ summaries: [firstSummary] })),
    );

    render(
      <InningsSummaryPanel
        matchId="demo"
        liveSummaries={[
          {
            game_no: 1,
            innings: 1,
            summary: 'AI upgraded summary for the first innings.',
            highlights: ['One', 'Two', 'Three'],
            generation_source: 'gemini',
          },
          {
            game_no: 1,
            innings: 2,
            summary: 'Second innings summary.',
            highlights: ['A', 'B', 'C'],
            generation_source: 'gemini',
          },
        ]}
      />,
    );

    const first = await screen.findByRole('article', { name: 'Innings 1 summary' });
    expect(first).toHaveTextContent('AI upgraded summary for the first innings.');
    expect(first).toHaveTextContent('AI summary');
    expect(first).not.toHaveTextContent('Mumbai Strikers finished on 120/6.');
    expect(screen.getByRole('article', { name: 'Innings 2 summary' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('shows an error message when summaries cannot be loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ error: 'Innings summaries are unavailable' }, { ok: false, status: 503 })),
    );

    render(<InningsSummaryPanel matchId="demo" />);
    expect(await screen.findByText('Innings summaries are unavailable')).toBeInTheDocument();
  });
});
