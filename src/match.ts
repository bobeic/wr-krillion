export type Entity = { name: string; aliases: string[] };

export const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '');

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

const allowed = (len: number) => (len >= 9 ? 2 : len >= 5 ? 1 : 0);

/** Id of the entity the guess means: exact name/alias first, then the closest within typo tolerance. */
export function resolve(guess: string, entities: Record<string, Entity>, prefer: string[] = []): string | null {
  const g = normalize(guess);
  if (!g) return null;
  const forms = (id: string) => [entities[id].name, ...entities[id].aliases].map(normalize);
  const ids = [...prefer, ...Object.keys(entities).filter((id) => !prefer.includes(id))];
  const exact = ids.find((id) => forms(id).includes(g));
  if (exact) return exact;
  let best: string | null = null;
  let bestD = Infinity;
  for (const id of ids) {
    for (const f of forms(id)) {
      const d = distance(g, f);
      if (d <= allowed(f.length) && d < bestD) [best, bestD] = [id, d];
    }
  }
  return best;
}

/** Looser than resolve, for a "Did you mean" hint after a miss: a name the guess starts, or the closest within a third of its length. */
export function suggest(guess: string, entities: Record<string, Entity>): string | null {
  const g = normalize(guess);
  if (g.length < 3) return null;
  let best: string | null = null;
  let bestD = Infinity;
  for (const [id, e] of Object.entries(entities)) {
    for (const f of [e.name, ...e.aliases].map(normalize)) {
      const d = f.startsWith(g) ? 0 : distance(g, f);
      if (d <= Math.max(2, Math.floor(f.length / 3)) && d < bestD) [best, bestD] = [id, d];
    }
  }
  return best;
}
