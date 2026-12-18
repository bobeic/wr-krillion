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
import { suggest } from './match.ts';
assert.equal(suggest('miss for', E), 'miss-fortune'); // prefix
assert.equal(suggest('mis fotrune', E), 'miss-fortune'); // too far for resolve, close enough to hint
assert.equal(resolve('mis fotrune', E), null);
assert.equal(suggest('zzzzzz', E), null);
const I = {
  maw: { name: 'Maw of Malmortius', aliases: [] },
  garg: { name: 'Gargoyle Stoneplate', aliases: [] },
  ie: { name: 'Infinity Edge', aliases: ['ie'] },
  iorb: { name: 'Infinity Orb', aliases: [] },
  oorb: { name: 'Oblivion Orb', aliases: [] },
  null: { name: 'Null-Magic Mantle', aliases: [] },
};
assert.equal(suggest('maw', I), 'maw');
assert.equal(suggest('malmortius', I), 'maw'); // later word
assert.equal(suggest('stoneplate', I), 'garg');
assert.equal(suggest('stonplate', I), 'garg'); // misspelt word
assert.equal(suggest('stoneplat', I), 'garg'); // start of a word
assert.equal(suggest('magic', I), 'null'); // hyphenated word
assert.equal(suggest('infinity', I), null); // shared word: no hint
assert.equal(suggest('orb', I), null);
assert.equal(suggest('off', I), null); // short words need an exact match
console.log('suggest ok');
