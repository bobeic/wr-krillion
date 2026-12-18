import DATA from './prompts.json';

export type Tier = 'Iron' | 'Gold' | 'Master' | 'Challenger' | 'Rank 1';
export type Prompt = { id: string; text: string; kind: 'champion' | 'item' | 'rune' | 'spell' | 'skinline'; answers: [string, Tier][] };

export const PROMPTS = DATA.prompts as Prompt[];
export const ENTITIES = DATA.entities as Record<Prompt['kind'], Record<string, { name: string; aliases: string[] }>>;
export const POINTS = DATA.points as Record<Tier, number>;

export const RANKS = [
  ['Iron', '#8a8a8a'], ['Bronze', '#b07040'], ['Silver', '#b4c3cd'], ['Gold', '#e6b450'], ['Platinum', '#3cb4a0'],
  ['Emerald', '#2ecc71'], ['Diamond', '#5a8cff'], ['Master', '#b45ad2'], ['Grandmaster', '#e05050'], ['Challenger', '#8fe3ff'],
] as const;

/** 7 answers × 100 max = 700; ten equal bands from Iron to Challenger. */
export const rankFor = (score: number) => RANKS[Math.min(9, Math.floor(score / 70))];

export const tierColor = (t: Tier) => (t === 'Rank 1' ? '#ffffff' : RANKS.find(([n]) => n === t)![1]);

export function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/** Same 7 prompts for everyone each UTC day: drawn at random from all prompts, never two of one family. */
export function promptsFor(date: string): Prompt[] {
  const day = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  // family = "letter", "kit", "item-stat"... the one-off item prompts share "item-type", runes/spells/skin lines share "other"
  const family = (p: Prompt) =>
    p.kind === 'champion' ? p.id.split('-')[0]
    : p.kind !== 'item' ? 'other'
    : /^item-(from|stat)-/.test(p.id) ? p.id.split('-').slice(0, 2).join('-') : 'item-type';
  // 50 skin-line prompts together weigh as 16, else one shows up almost every day
  const weight = (p: Prompt) => (family(p) === 'skin' ? 16 / 50 : 1);
  const top = (p: Prompt) => p.kind + ':' + p.answers.find(([, t]) => t === 'Rank 1')![0];
  // ponytail: fresh draw per day, so a prompt can come back within days; use a no-repeat cycle if that bugs players
  let s = day;
  const rand = () => { // mulberry32: consecutive days still give unrelated draws
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // weighted draw without replacement: each prompt's key is rand^(1/weight), highest keys first
  const order = PROMPTS.map((p) => [p, rand() ** (1 / weight(p))] as const).sort((a, b) => b[1] - a[1]);
  const out: Prompt[] = [];
  const used = new Set<string>(); // families, and Rank 1 answers so one is never the top pick twice in a day
  for (const [p] of order) {
    if (used.has(family(p)) || used.has(top(p))) continue;
    out.push(p);
    used.add(family(p)).add(top(p));
    if (out.length === 7) break;
  }
  return out;
}
