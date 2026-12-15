import { useState, useEffect, useRef } from 'react';
import { promptsFor, todayKey, ENTITIES, POINTS, RANKS, rankFor, tierColor, type Tier, type Prompt } from './daily';
import { resolve, suggest } from './match';

const SECONDS = 30;
type Result = { id: string; tier: Tier } | null;

function Countdown() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((next.getTime() - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, '0');
  return <span className="font-display text-rift-teal">{pad(Math.floor(s / 3600))}:{pad(Math.floor((s % 3600) / 60))}:{pad(s % 60)}</span>;
}

const MAX_LP = 700;
const EMOJI: Record<Tier, string> = { Iron: '⬛', Gold: '🟨', Master: '🟪', Challenger: '🟦', 'Rank 1': '🌟' };

/** Animates a number toward its target; jumps straight there when the player prefers reduced motion. */
function useCountUp(target: number) {
  const [shown, setShown] = useState(target);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(target);
    const from = shown;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 1200);
      setShown(Math.round(from + (target - from) * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return shown;
}

/** The ladder beside the game: ten rank bands, the ones you've reached lit, and your marker riding up them. */
function ClimbRail({ score }: { score: number }) {
  const f = Math.min(score, MAX_LP - 1) / MAX_LP;
  const [rank, color] = rankFor(score);
  return (
    <div className="sticky top-6 h-[min(32rem,75vh)] w-3 sm:w-4 shrink-0" aria-hidden>
      <div className="absolute inset-0 flex flex-col-reverse overflow-hidden rounded-full ring-1 ring-rift-gold/30">
        {RANKS.map(([name, c], i) => (
          <div key={name} className="flex-1 transition-opacity duration-700" style={{ background: c, opacity: f * 10 >= i ? 1 : 0.18 }} />
        ))}
      </div>
      <div className="climb-marker absolute left-1/2 -translate-x-1/2 translate-y-1/2" style={{ bottom: `${f * 100}%` }}>
        <div className="w-5 h-5 sm:w-6 sm:h-6 rotate-45 border-2 border-rift-gold-light shadow-[0_0_14px_currentColor]" style={{ background: color, color }} />
        <div className="hidden lg:block absolute left-8 top-1/2 -translate-y-1/2 whitespace-nowrap font-display text-sm" style={{ color }}>{rank}</div>
      </div>
    </div>
  );
}

const Badge = ({ tier }: { tier: Tier }) => (
  <span className="font-display text-xs px-2 py-0.5 border inline-flex items-center gap-1.5" style={{ color: tierColor(tier), borderColor: tierColor(tier) }}>
    <span aria-hidden className={`size-1.5 rotate-45 border border-current ${tier === 'Rank 1' ? 'bg-current' : ''}`} />
    {tier} +{POINTS[tier]}
  </span>
);

const TIER_KEY: Record<Tier, string> = { Iron: 'iron', Gold: 'gold', Master: 'master', Challenger: 'challenger', 'Rank 1': 'rank1' };
/** How long a reveal holds before the next prompt: Rank 1 gets time to land. */
const HOLD = (t: Tier) => (t === 'Rank 1' ? 2600 : 1200);

/** The tier stamp after an answer locks in. Ceremony escalates with rarity; the diamond is the rail's marker. */
export function TierReveal({ tier }: { tier: Tier }) {
  const k = TIER_KEY[tier];
  return (
    <div className="reveal" data-tier={k} style={{ '--tier': tierColor(tier) } as React.CSSProperties}>
      <div className="reveal-core">
      <div className="reveal-emblem" aria-hidden>
        {k === 'rank1' && <span className="reveal-rays" />}
        {k === 'rank1' && [0, 1, 2].map((i) => <span key={i} className="reveal-shock" />)}
        <span className="reveal-diamond" />
        {(k === 'master' || k === 'challenger' || k === 'rank1') && <span className="reveal-ring" />}
        {(k === 'challenger' || k === 'rank1') && <span className="reveal-ring reveal-ring-2" />}
      </div>
      <div className="reveal-name font-display font-extrabold">{tier}</div>
      </div>
    </div>
  );
}

/** Where the answer sits among the prompt's valid answers (stored most obvious first). */
function rarity(p: Prompt, id: string) {
  const n = p.answers.length;
  const i = p.answers.findIndex(([a]) => a === id);
  if (p.answers[i][1] === 'Rank 1') return `The rarest of ${n} valid answers`;
  if (i === 0) return `The most common of ${n} valid answers`;
  return `Rarer than ${Math.min(99, Math.round((100 * i) / (n - 1)))}% of the ${n} valid answers`;
}

export default function Game() {
  const date = todayKey();
  // practice runs reuse the daily picker with a random date; nothing is saved
  const [practice, setPractice] = useState<string | null>(null);
  const prompts = promptsFor(practice ?? date);
  const [results, setResults] = useState<Result[]>([]);
  // keyed on the day's prompt ids, so a rebuilt prompt list never loads a stale save
  const saveKey = 'ladder-' + date + ':' + promptsFor(date).map((p) => p.id).join(',');
  const [started, setStarted] = useState(false);
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState('');
  const [hint, setHint] = useState<string | null>(null); // "Did you mean" after a miss
  const [left, setLeft] = useState(SECONDS);
  const [flash, setFlash] = useState<Result>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(saveKey);
      if (saved) setResults(JSON.parse(saved));
    } catch {}
  }, [saveKey]);

  const idx = results.length;
  const done = idx >= prompts.length;
  const prompt = prompts[idx];

  const record = (r: Result) => {
    const next = [...results, r];
    setResults(next);
    // ponytail: progress saves per finished prompt; a reload mid-prompt restarts that prompt's timer
    if (!practice) localStorage.setItem(saveKey, JSON.stringify(next));
    setInput('');
    setMsg('');
    setHint(null);
    setLeft(SECONDS);
    setFlash(null);
  };

  useEffect(() => {
    if (!started || done || flash) return;
    if (left <= 0) return record(null);
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  });

  useEffect(() => inputRef.current?.focus(), [idx, started]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    guess(!input.trim() && hint ? hint : input); // a miss clears the box, so Enter on an empty box takes the hint
  };
  const guess = (text: string) => {
    if (flash) return;
    const ents = ENTITIES[prompt.kind];
    const id = resolve(text, ents, prompt.answers.map(([a]) => a));
    setHint(null);
    const hit = prompt.answers.find(([a]) => a === id);
    if (hit) {
      setFlash({ id: hit[0], tier: hit[1] });
      setTimeout(() => record({ id: hit[0], tier: hit[1] }), HOLD(hit[1]));
    } else {
      const s = id ? null : suggest(text, ents);
      setMsg(id ? `${ents[id].name} doesn't fit` : s ? '' : 'Not recognised');
      setHint(s && ents[s].name);
      setInput('');
    }
  };

  const startPractice = () => {
    setPractice(new Date(Date.UTC(2000, 0, 1) + Math.floor(Math.random() * 1e5) * 86400000).toISOString().slice(0, 10));
    setResults([]);
    setLeft(SECONDS);
    setStarted(true);
  };
  const practiceButton = (
    <button onClick={startPractice} className="font-display tracking-wider border border-rift-gold/60 hover:bg-rift-gold/10 text-rift-gold px-6 py-2">
      {practice ? 'Another practice run' : 'Practice run'}
    </button>
  );

  const score = results.reduce((s, r) => s + (r ? POINTS[r.tier] : 0), 0);
  const [rank, rankColor] = rankFor(score);
  const shownLP = useCountUp(score);

  // A promotion moment whenever a new answer lifts you into a higher rank (not on loading a saved run).
  const [promoted, setPromoted] = useState<string | null>(null);
  const lastRank = useRef<string | null>(null);
  useEffect(() => {
    if (lastRank.current && started && rank !== lastRank.current) {
      setPromoted(rank);
      const t = setTimeout(() => setPromoted(null), 2200);
      lastRank.current = rank;
      return () => clearTimeout(t);
    }
    lastRank.current = rank;
  }, [rank, started]);

  const [shared, setShared] = useState(false);
  const share = async () => {
    const text = [
      `Wild Rift Krillion ${practice ? '(practice)' : date}`,
      `${rank}, ${score} LP`,
      results.map((r) => (r ? EMOJI[r.tier] : '⬜')).join(''),
      location.origin + location.pathname,
    ].join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setShared(true);
        setTimeout(() => setShared(false), 2000);
      }
    } catch {} // share sheet dismissed
  };

  return (
    <main className="max-w-3xl w-full mx-auto px-3 py-8 flex gap-4 sm:gap-10 overflow-x-clip">
      <div className="climb-sky" style={{ backgroundPositionY: `${100 - (Math.min(score, MAX_LP) / MAX_LP) * 100}%` }} />
      <div className="rank-watermark" style={{ color: rankColor }} aria-hidden>{rank}</div>
      <ClimbRail score={score} />
      <div className="flex-1 min-w-0 relative">
      {promoted && (
        <div role="status" className="fixed inset-0 z-20 pointer-events-none grid items-end justify-items-center pb-[14vh]">
          <div className="promote-flash absolute inset-0" style={{ background: `radial-gradient(circle at 50% 80%, ${rankColor}55, transparent 60%)` }} />
          <div className="promote relative text-center font-display font-extrabold px-4" style={{ color: rankColor, textShadow: '0 2px 0 #010a13, 0 0 30px #010a13' }}>
            <div className="text-xl sm:text-2xl text-rift-gold-light">Promoted to</div>
            <div className="text-5xl sm:text-7xl">{promoted}</div>
          </div>
        </div>
      )}
      <h1 className={`font-display font-extrabold text-center tracking-widest text-rift-gold-light transition-[font-size] duration-500 ${started && !done ? 'text-3xl mb-4' : 'text-5xl sm:text-6xl'}`}
        style={{ textShadow: '0 2px 0 #785a28' }}>LADDER</h1>
      {!(started && !done) && <p className="mt-2 mb-8 text-center text-rift-gold/80 text-lg">Seven Wild Rift prompts. The rarer your answer, the higher you climb.</p>}

      {flash?.tier === 'Rank 1' && (
        <div className="rank1-screen" aria-hidden />
      )}
      <div className={`${flash?.tier === 'Rank 1' ? 'rank1-shake ' : ''}p-4 sm:p-6 bg-rift-panel/85 backdrop-blur-sm border border-rift-gold/40 shadow-[0_0_40px_rgba(0,0,0,0.5)]`}>
        {!started && !done && (
          <div className="text-center space-y-4">
            <p>Every answer that fits counts, but obvious picks barely move you. {SECONDS} seconds per prompt; wrong guesses only cost time.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {(Object.keys(POINTS) as Tier[]).map((t) => <Badge key={t} tier={t} />)}
            </div>
            <button onClick={() => setStarted(true)} className="font-display tracking-wider border border-rift-teal bg-rift-teal/15 hover:bg-rift-teal/30 text-rift-teal px-6 py-2">
              {idx ? `Resume (${idx}/7)` : 'Start climb'}
            </button>
            <div>{practiceButton}</div>
          </div>
        )}

        {started && !done && (
          <div className="space-y-4">
            <div className="flex justify-between text-sm text-rift-gold/70">
              <span>{practice ? 'Practice, prompt' : 'Prompt'} {idx + 1} of {prompts.length}</span>
              <span className="font-display text-rift-gold-light">{shownLP} LP</span>
              <span className={`tabular-nums ${left <= 5 ? 'text-red-400' : ''}`}>{left}s</span>
            </div>
            <div className="h-1 bg-rift-navy"><div className="h-1 bg-rift-teal transition-all" style={{ width: `${(left / SECONDS) * 100}%` }} /></div>
            <h2 className="font-display text-2xl text-center">{prompt.text}</h2>
            {flash ? (
              <div className="text-center space-y-1" aria-live="polite">
                <div className="text-xl">{ENTITIES[prompt.kind][flash.id].name}</div>
                <TierReveal tier={flash.tier} />
                <div className="font-display text-rift-gold-light">+{POINTS[flash.tier]} LP</div>
                <div className="text-sm text-rift-gold/70">{rarity(prompt, flash.id)}</div>
              </div>
            ) : (
              <form onSubmit={submit} className="flex gap-2 justify-center">
                <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} aria-label="Your answer"
                  className="border border-rift-gold/60 px-3 py-2 w-64 min-w-0 flex-1 sm:flex-none bg-rift-navy text-rift-gold-light focus:outline-none focus:border-rift-teal" />
                <button className="font-display border border-rift-teal bg-rift-teal/15 hover:bg-rift-teal/30 text-rift-teal px-4 whitespace-nowrap">Lock in</button>
                <button type="button" onClick={() => record(null)} className="text-rift-gold/60 hover:text-rift-gold px-2">Skip</button>
              </form>
            )}
            <p className="text-center text-red-400 h-5">
              {hint ? (
                <button type="button" onClick={() => guess(hint)} className="text-rift-teal hover:underline">Did you mean {hint}?</button>
              ) : msg}
            </p>
          </div>
        )}

        {done && (
          <div className="space-y-5">
            <div className="text-center">
              <div className="stamp font-display text-4xl sm:text-5xl font-extrabold break-words" style={{ color: rankColor, textShadow: `0 0 24px ${rankColor}` }}>{rank}</div>
              <div className="text-rift-gold/80 text-lg">{shownLP} of {MAX_LP} LP</div>
              <div className="text-2xl tracking-widest mt-2" aria-label="Your answers by tier">{results.map((r) => (r ? EMOJI[r.tier] : '⬜')).join('')}</div>
              <button onClick={share} className="mt-3 font-display tracking-wider border border-rift-teal bg-rift-teal/15 hover:bg-rift-teal/30 text-rift-teal px-6 py-2">
                {shared ? 'Copied to clipboard' : 'Share result'}
              </button>
            </div>
            <ul className="space-y-3">
              {prompts.map((p, i) => {
                const r = results[i];
                const top = p.answers.find(([, t]) => t === 'Rank 1')!;
                return (
                  <li key={p.id} className="border-b border-rift-gold/20 pb-2">
                    <div className="font-semibold">{p.text}</div>
                    <div className="text-sm flex flex-wrap gap-2 items-center">
                      {r ? <>{ENTITIES[p.kind][r.id].name} <Badge tier={r.tier} /></> : <span className="text-rift-gold/50">No answer</span>}
                    </div>
                    <div className="text-xs text-rift-gold/60">
                      Rank 1 was {ENTITIES[p.kind][top[0]].name}, out of {p.answers.length} valid answers
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap justify-center gap-3">
              {practiceButton}
              {practice && (
                <button onClick={() => location.reload()} className="text-rift-gold/70 hover:text-rift-gold px-4">Back to daily</button>
              )}
            </div>
            <p className="text-center text-sm text-rift-gold/60">Next daily climb in <Countdown /></p>
          </div>
        )}
      </div>
      </div>
    </main>
  );
}
