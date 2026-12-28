// A small BM25-style sparse encoder.
//
// A sparse vector lists only the words a text contains: { indices, values }.
// - index:  a hash of the word, so the same word always gets the same number.
// - value:  for a chunk, how important the word is inside it (BM25 term
//           frequency); for a query, 1.
// Qdrant multiplies in IDF (rare words count more) through the "idf" modifier.

import { getBm25Settings } from '../config/hybrid.js';

const STOPWORDS = new Set(
  ('a an and are as at be been but by can do does for from had has have how i if in into is it its ' +
    'me my of on or our shall should so that the their them then there these they this to was we ' +
    'were what when where which who will with would you your many much')
    .split(' ')
);

// Very light English stemming: only plurals, so "days" matches "day".
function stem(word) {
  if (!/^[a-z]+$/.test(word) || word.length < 4) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

export function tokenize(text) {
  // Letters, marks (needed for Hindi etc.) and digits. Joined codes such as
  // "HR-POL-004" or "v1.2" are kept whole AND split into their parts.
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:[-._][\p{L}\p{M}\p{N}]+)*/gu) ?? [];

  return words.flatMap((word) => {
    const parts = word.split(/[-._]/);
    const all = parts.length > 1 ? [word, ...parts] : parts;
    return all.filter((term) => !STOPWORDS.has(term)).map(stem);
  });
}

// FNV-1a: a fixed 32-bit hash, the same on every computer and every run.
export function termIndex(term) {
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(term, 'utf8')) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  }
  return hash;
}

// Adds up values that share an index, so indices are unique as Qdrant requires.
function toSparseVector(entries) {
  const vector = new Map();
  for (const [term, value] of entries) {
    const index = termIndex(term);
    vector.set(index, (vector.get(index) ?? 0) + value);
  }
  return { indices: [...vector.keys()], values: [...vector.values()] };
}

export function encodeDocument(text) {
  const { k1, b, averageLength } = getBm25Settings();
  const terms = tokenize(text);
  const counts = new Map();
  for (const term of terms) counts.set(term, (counts.get(term) ?? 0) + 1);

  const lengthWeight = k1 * (1 - b + (b * terms.length) / averageLength);
  return toSparseVector([...counts].map(([term, tf]) => [term, (tf * (k1 + 1)) / (tf + lengthWeight)]));
}

export const encodeQuery = (text) => toSparseVector([...new Set(tokenize(text))].map((term) => [term, 1]));

// Stored with every chunk, so reindexing can find chunks encoded differently.
export function encoderVersion() {
  const { k1, b, averageLength } = getBm25Settings();
  return `bm25-v1:k1=${k1},b=${b},avg=${averageLength}`;
}
