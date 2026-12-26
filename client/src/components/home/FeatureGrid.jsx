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
      className="relative overflow-hidden border-y border-india-line bg-india-light text-india-navy"
    >
      <div
        className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-india-blue/40 to-transparent"
        aria-hidden="true"
      />
      <div
        className="absolute -right-24 top-0 h-72 w-72 rounded-full bg-india-blue/[0.07] blur-3xl"
        aria-hidden="true"
      />
      <div className="container-page relative scroll-mt-20 py-14 sm:py-20">
        <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-india-blue">
          Built for match day
        </p>
        <h2
          id="features-heading"
          className="mt-2 font-display text-3xl font-extrabold uppercase tracking-wide text-india-navy sm:text-4xl"
        >
          One screen for the whole match
        </h2>
        <div className="mt-4 flex items-center gap-1.5" aria-hidden="true">
          <span className="h-1 w-8 rounded-full bg-india-saffron" />
          <span className="h-1 w-8 rounded-full bg-india-blue" />
          <span className="h-1 w-8 rounded-full bg-india-green" />
        </div>

        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ title, description, icon: Icon }) => (
            <li
              key={title}
              className="group rounded-2xl border border-india-line bg-white p-5 shadow-panel transition duration-300 ease-out-expo hover:-translate-y-0.5 hover:border-india-blue/30 hover:shadow-lift"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15 transition group-hover:bg-india-blue group-hover:text-white">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-bold text-india-navy">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-india-muted">{description}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
