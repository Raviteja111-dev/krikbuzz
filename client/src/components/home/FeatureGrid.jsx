import {
  Activity,
  ListOrdered,
  MessageCircle,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';

const FEATURES = [
  {
    title: 'Live scoreboard',
    description: 'Runs, wickets, overs and run rate that stay correct to the ball.',
    icon: Activity,
  },
  {
    title: 'Ball-by-ball feed',
    description: 'Every delivery in order, with reconnection replay so you never miss one.',
    icon: ListOrdered,
  },
  {
    title: 'Over predictions',
    description: 'Call the runs for the next over and climb the live leaderboard.',
    icon: Target,
  },
  {
    title: 'Leaderboard',
    description: 'See where you rank as every over settles.',
    icon: Trophy,
  },
  {
    title: 'Fan chat',
    description: 'Realtime match talk with AI moderation keeping it clean.',
    icon: MessageCircle,
  },
  {
    title: 'Ask the match',
    description: 'Grounded answers from real match data — never invented numbers.',
    icon: Sparkles,
  },
];

export default function FeatureGrid() {
  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="border-y border-white/10 bg-night-900/40"
    >
      <div className="container-page scroll-mt-20 py-12 sm:py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pitch-400">
          Built for match day
        </p>
        <h2
          id="features-heading"
          className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl"
        >
          One screen for the whole match
        </h2>

        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ title, description, icon: Icon }) => (
            <li
              key={title}
              className="card p-5 transition hover:border-pitch-500/30 hover:bg-night-850"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-pitch-400 ring-1 ring-inset ring-white/10">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{description}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
