import { useState, useEffect, useRef } from 'react';
import { promptsFor, todayKey, ENTITIES, POINTS, rankFor, tierColor, type Tier } from './daily';
import { resolve } from './match';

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

const Badge = ({ tier }: { tier: Tier }) => (
  <span className="font-display text-xs px-2 py-0.5 border" style={{ color: tierColor(tier), borderColor: tierColor(tier) }}>
    {tier} +{POINTS[tier]}
  </span>
);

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
    if (flash) return;
    const ents = ENTITIES[prompt.kind];
    const id = resolve(input, ents, prompt.answers.map(([a]) => a));
    const hit = prompt.answers.find(([a]) => a === id);
    if (hit) {
      setFlash({ id: hit[0], tier: hit[1] });
      setTimeout(() => record({ id: hit[0], tier: hit[1] }), 1200);
    } else {
      setMsg(id ? `${ents[id].name} doesn't fit` : 'Not recognised');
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

  return (
    <main className="max-w-2xl w-full mx-auto px-3 py-10">
      <h1 className="font-display text-5xl sm:text-6xl font-extrabold text-center tracking-widest bg-gradient-to-b from-rift-gold-light to-rift-gold bg-clip-text text-transparent">LADDER</h1>
      <p className="mt-2 mb-8 text-center text-rift-gold/80">Seven Wild Rift prompts. The rarer your answer, the higher you climb.</p>

      <div className="p-4 sm:p-6 bg-rift-panel/80 border border-rift-gold/40 shadow-[0_0_30px_rgba(10,200,185,0.15)]">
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
              <span>{practice ? 'Practice · ' : ''}Prompt {idx + 1} / {prompts.length}</span>
              <span className={left <= 5 ? 'text-red-400' : ''}>{left}s</span>
            </div>
            <div className="h-1 bg-rift-navy"><div className="h-1 bg-rift-teal transition-all" style={{ width: `${(left / SECONDS) * 100}%` }} /></div>
            <h2 className="font-display text-2xl text-center">{prompt.text}</h2>
            {flash ? (
              <div className="text-center text-xl">
                {ENTITIES[prompt.kind][flash.id].name} <Badge tier={flash.tier} />
              </div>
            ) : (
              <form onSubmit={submit} className="flex gap-2 justify-center">
                <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} aria-label="Your answer"
                  className="border border-rift-gold/60 px-3 py-2 w-64 bg-rift-navy text-rift-gold-light focus:outline-none focus:border-rift-teal" />
                <button className="font-display border border-rift-teal bg-rift-teal/15 hover:bg-rift-teal/30 text-rift-teal px-4">Lock in</button>
                <button type="button" onClick={() => record(null)} className="text-rift-gold/60 hover:text-rift-gold px-2">Skip</button>
              </form>
            )}
            <p className="text-center text-red-400 h-5">{msg}</p>
          </div>
        )}

        {done && (
          <div className="space-y-5">
            <div className="text-center">
              <div className="font-display text-4xl font-extrabold" style={{ color: rankColor }}>{rank}</div>
              <div className="text-rift-gold/80">{score} / 700 LP</div>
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
                      Rank 1 answer: {ENTITIES[p.kind][top[0]].name} · {p.answers.length} valid answers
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
    </main>
  );
}
