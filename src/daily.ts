import DATA from './prompts.json';

export type Tier = 'Iron' | 'Gold' | 'Master' | 'Challenger' | 'Rank 1';
export type Prompt = { id: string; text: string; kind: 'champion' | 'item' | 'rune' | 'spell' | 'skinline'; answers: [string, Tier][] };

export const PROMPTS = DATA.prompts as Prompt[];
export const ENTITIES = DATA.entities as Record<Prompt['kind'], Record<string, { name: string; aliases: string[] }>>;
export const POINTS = DATA.points as Record<Tier, number>;

export const RANKS = [
  ['Iron', '#7a7a7a'], ['Bronze', '#b07040'], ['Silver', '#b4c3cd'], ['Gold', '#e6b450'], ['Platinum', '#3cb4a0'],
  ['Emerald', '#2ecc71'], ['Diamond', '#5a8cff'], ['Master', '#b45ad2'], ['Grandmaster', '#e05050'], ['Challenger', '#f5d76e'],
] as const;

/** 7 answers × 100 max = 700; ten equal bands from Iron to Challenger. */
export const rankFor = (score: number) => RANKS[Math.min(9, Math.floor(score / 70))];

export const tierColor = (t: Tier) => (t === 'Rank 1' ? '#ffffff' : RANKS.find(([n]) => n === t)![1]);

export function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function shuffled<T>(xs: T[], seed: number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const j = Math.floor((seed / 2147483648) * (i + 1)); // high bits: an LCG's low bits cycle and bias small shuffles
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Same 7 prompts for everyone each UTC day: 4 champion, 2 item, 1 rune/spell/skin line. */
export function promptsFor(date: string): Prompt[] {
  const day = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  // family = "letter", "lane", "item-stat"... so a day never gets two prompts of the same kind
  const family = (p: Prompt) => p.id.split('-').slice(0, p.kind === 'item' ? 2 : 1).join('-');
  const top = (p: Prompt) => p.kind + ':' + p.answers.find(([, t]) => t === 'Rank 1')![0];
  const usedTops = new Set<string>(); // one answer is never Rank 1 for two prompts on the same day
  // pick n different families first, then one prompt from each, so big families (50 skin lines) don't crowd out small ones
  const pick = (pool: Prompt[], n: number, seed: number) => {
    const groups = new Map<string, Prompt[]>();
    for (const p of pool) groups.set(family(p), [...(groups.get(family(p)) ?? []), p]);
    // ponytail: fresh shuffle per day, so a prompt can come back within days; use a no-repeat cycle if that bugs players
    const fams = shuffled([...groups.keys()], day * 7919 + seed);
    const out: Prompt[] = [];
    for (const f of fams) {
      const p = shuffled(groups.get(f)!, day * 104729 + seed).find((q) => !usedTops.has(top(q)));
      if (p) {
        out.push(p);
        usedTops.add(top(p));
      }
      if (out.length === n) break;
    }
    return out;
  };
  const champ = PROMPTS.filter((p) => p.kind === 'champion');
  const item = PROMPTS.filter((p) => p.kind === 'item');
  const other = PROMPTS.filter((p) => p.kind !== 'champion' && p.kind !== 'item');
  const [c, i] = [pick(champ, 4, 1), pick(item, 2, 2)];
  return [c[0], i[0], c[1], c[2], i[1], c[3], pick(other, 1, 3)[0]];
}
