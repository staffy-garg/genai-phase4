// Run with: npm test

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chunkText, generateChunks } from '../src/services/chunking.service.js';

const sentence = (i) => `Policy sentence number ${i} explains one rule. `;
const longText = Array.from({ length: 60 }, (_, i) => sentence(i)).join('');

// Every chunk must be a slice of the input, in order, with no gap between them.
function assertCovers(text, chunks) {
  let covered = 0;
  let searchFrom = 0;
  for (const chunk of chunks) {
    const start = text.indexOf(chunk, searchFrom);
    assert.notEqual(start, -1, 'chunk is not part of the text');
    assert.equal(text.slice(covered, Math.max(covered, start)).trim(), '', 'text was lost');
    covered = start + chunk.length;
    searchFrom = start + 1;
  }
  assert.equal(text.slice(covered).trim(), '', 'the end was lost');
}

test('short text stays in one chunk and empty text gives none', () => {
  assert.deepEqual(chunkText('Hello world.'), ['Hello world.']);
  assert.deepEqual(chunkText('   \n\n  '), []);
});

test('long text becomes overlapping chunks that lose nothing', () => {
  const chunks = chunkText(longText, { size: 200, overlap: 60 });

  assert.ok(chunks.length > 10);
  assert.ok(chunks.every((chunk) => chunk.length > 0 && chunk.length <= 240));
  assertCovers(longText, chunks);
  // The start of each chunk repeats the end of the one before.
  assert.ok(chunks[0].includes(chunks[1].slice(0, 30)));
});

test('zero overlap repeats nothing', () => {
  const chunks = chunkText(longText, { size: 200, overlap: 0 });
  assert.equal(chunks.join(' '), longText.trim());
});

test('paragraph boundaries are preferred', () => {
  const paragraphs = ['A'.repeat(20) + ' first.', 'B'.repeat(20) + ' second.', 'C'.repeat(20) + ' third.'];
  const chunks = chunkText(paragraphs.join('\n\n'), { size: 70, overlap: 0 });
  assert.deepEqual(chunks, [`${paragraphs[0]}\n\n${paragraphs[1]}`, paragraphs[2]]);
});

test('oversized sentences and words are still split', () => {
  const noPunctuation = Array.from({ length: 300 }, (_, i) => `w${i} `).join('');
  const noSpaces = '😀'.repeat(400);

  for (const text of [noPunctuation, noSpaces]) {
    const chunks = chunkText(text, { size: 100, overlap: 20 });
    assert.ok(chunks.every((chunk) => chunk.length <= 120));
    assert.ok(chunks.every((chunk) => chunk.isWellFormed()), 'an emoji was cut in half');
  }
  assertCovers(noPunctuation, chunkText(noPunctuation, { size: 100, overlap: 20 }));
});

test('a tiny last piece joins the chunk before it', () => {
  const chunks = chunkText(`${'x'.repeat(95)}. End.`, { size: 100, overlap: 0 });
  assert.equal(chunks.length, 1);
});

test('invalid settings are rejected', () => {
  for (const options of [{ size: 0 }, { size: 100, overlap: -1 }, { size: 100, overlap: 51 }, { size: 1.5 }]) {
    assert.throws(() => chunkText('text', options), RangeError);
  }
});

test('page numbers are kept and chunk indexes run across pages', () => {
  const chunks = generateChunks(
    [
      { pageNumber: 1, text: 'Page one.' },
      { pageNumber: 3, text: 'Page three.' },
    ],
    { size: 500, overlap: 100 }
  );
  assert.deepEqual(chunks, [
    { chunkIndex: 0, pageNumber: 1, text: 'Page one.' },
    { chunkIndex: 1, pageNumber: 3, text: 'Page three.' },
  ]);
});
