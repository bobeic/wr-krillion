// Run: node --experimental-strip-types src/match.check.ts
import assert from 'node:assert';
import { resolve } from './match.ts';

const E = {
  'miss-fortune': { name: 'Miss Fortune', aliases: ['mf'] },
  reksai: { name: "Rek'Sai", aliases: [] },
  vi: { name: 'Vi', aliases: [] },
  vex: { name: 'Vex', aliases: [] },
  'dominiks-regards': { name: 'Dominik’s Regards', aliases: ['ldr'] },
};

assert.equal(resolve('MF', E), 'miss-fortune');
assert.equal(resolve('reksai', E), 'reksai');
assert.equal(resolve('rek sai', E), 'reksai');
assert.equal(resolve('miss fortnue', E), 'miss-fortune'); // typo
assert.equal(resolve("dominik's regards", E), 'dominiks-regards'); // straight vs curly apostrophe
assert.equal(resolve('vx', E), null); // short names need an exact match
assert.equal(resolve('', E), null);
console.log('ok');
