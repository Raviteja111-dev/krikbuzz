// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import Match3DView from '../../client/src/components/match/Match3DView.jsx';

const match = {
  id: 'demo',
  name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
  team1: 'Mumbai Strikers',
  team2: 'Chennai Chargers',
  status: 'live',
  current_innings: 1,
  batting_team: 'Mumbai Strikers',
  bowling_team: 'Chennai Chargers',
  striker: 'Kabir Chopra',
  non_striker: 'Rohan Mehta',
  current_bowler: 'Vivek Nayak',
  scorecard: { runs: 104, wickets: 2, overs: '10.4', run_rate: 9.75, legal_balls: 64 },
  this_over: [],
};

const events = [
  {
    type: 'ball',
    seq: 100,
    innings: 1,
    over: 10,
    ball: 4,
    batter: 'Kabir Chopra',
    runs: 4,
    batter_runs: 4,
    extras: 0,
    extra_type: null,
    wicket: false,
  },
  {
    type: 'ball',
    seq: 101,
    innings: 1,
    over: 10,
    ball: 5,
    batter: 'Kabir Chopra',
    runs: 0,
    batter_runs: 0,
    extras: 0,
    extra_type: null,
    wicket: true,
  },
  {
    type: 'ball',
    seq: 102,
    innings: 1,
    over: 10,
    ball: 5,
    batter: 'Kabir Chopra',
    runs: 1,
    batter_runs: 0,
    extras: 1,
    extra_type: 'wide',
    wicket: false,
  },
];

describe('3D pitch view', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders the static pitch scene with grounded score, over and player data', () => {
    render(<Match3DView match={match} events={events} />);

    const view = screen.getByTestId('match-3d-view');
    expect(view).toHaveAttribute('data-mode', 'still');
    expect(screen.getByRole('heading', { level: 3, name: 'Pitch view' })).toBeInTheDocument();
    expect(screen.getByText('Static view')).toBeInTheDocument();
    expect(screen.getByTestId('match-3d-still')).toBeInTheDocument();
    expect(screen.queryByTestId('match-3d-canvas')).not.toBeInTheDocument();

    expect(screen.getByTestId('match-3d-over-summary')).toHaveTextContent(
      '3 deliveries · 5 runs · 1 wicket',
    );

    const deliveries = screen.getByRole('list', { name: 'Current over deliveries' });
    const chips = within(deliveries).getAllByRole('listitem');
    expect(chips).toHaveLength(3);
    expect(chips[0]).toHaveTextContent('4');
    expect(chips[0]).toHaveTextContent('9.4');
    expect(chips[1]).toHaveTextContent('W');
    expect(chips[1]).toHaveTextContent('9.5');
    expect(chips[2]).toHaveTextContent('wd');

    expect(screen.getByText('Kabir Chopra')).toBeInTheDocument();
    expect(screen.getByText('Rohan Mehta')).toBeInTheDocument();
    expect(screen.getByText('Vivek Nayak')).toBeInTheDocument();

    expect(
      screen.getByRole('img', {
        name: /Mumbai Strikers 104\/2 after 10\.4 overs\. This over: 3 deliveries · 5 runs · 1 wicket\. Striker: Kabir Chopra, Non-striker: Rohan Mehta, Bowler: Vivek Nayak\./,
      }),
    ).toBeInTheDocument();
  });

  it('updates the current over when a new delivery event arrives', () => {
    const { rerender } = render(<Match3DView match={match} events={events} />);
    expect(
      screen.getByRole('list', { name: 'Current over deliveries' }).querySelectorAll('li'),
    ).toHaveLength(3);

    rerender(
      <Match3DView
        match={match}
        events={[
          ...events,
          {
            type: 'ball',
            seq: 103,
            innings: 1,
            over: 10,
            ball: 5,
            batter: 'Kabir Chopra',
            runs: 6,
            batter_runs: 6,
            extras: 0,
            extra_type: null,
            wicket: false,
          },
        ]}
      />,
    );

    expect(screen.getByTestId('match-3d-over-summary')).toHaveTextContent(
      '4 deliveries · 11 runs · 1 wicket',
    );
    const chips = screen.getByRole('list', { name: 'Current over deliveries' }).querySelectorAll('li');
    expect(chips).toHaveLength(4);
    expect(chips[3]).toHaveTextContent('6');
  });

  it('shows an honest waiting state when the current over has no deliveries', () => {
    render(<Match3DView match={{ ...match, striker: null, non_striker: null, current_bowler: null }} events={[]} />);

    expect(screen.getByTestId('match-3d-over-summary')).toHaveTextContent(
      'No deliveries in this over yet',
    );
    expect(screen.getByText('Waiting for the first delivery of this over.')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Current over deliveries' })).not.toBeInTheDocument();
    expect(screen.queryByText('On the pitch')).not.toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: /Mumbai Strikers 104\/2 after 10\.4 overs\. This over: No deliveries in this over yet\./,
      }),
    ).toBeInTheDocument();
  });
});
