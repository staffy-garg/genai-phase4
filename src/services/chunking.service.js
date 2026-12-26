// Recursive, character-based text chunking.
// Every chunk is an exact slice of the input, so no text is changed or lost.

// Ways to split text, from the most natural boundary to the least.
// Each pattern splits AFTER the boundary, so joining the parts gives back the input.
const SPLITTERS = [
  /(?<=\n\n)/, // paragraphs and sections
  /(?<=[.!?。！？]["')\]]?\s)/, // sentences
  /(?<=\n)/, // lines
  /(?<=\s)/, // words
];

// Splits text into pieces no longer than `size`. A piece that is still too long
// is split again with the next, finer splitter. That is the "recursive" part.
function splitRecursively(text, size, level = 0) {
  if (text.length <= size) return [text];

  if (level === SPLITTERS.length) {
    // One enormous "word": cut it. Array.from keeps emoji and similar whole.
    const characters = Array.from(text);
    const pieces = [''];
    for (const character of characters) {
      if (pieces.at(-1).length + character.length > size) pieces.push('');
      pieces[pieces.length - 1] += character;
    }
    return pieces;
  }

  return text.split(SPLITTERS[level]).flatMap((part) => splitRecursively(part, size, level + 1));
}

// Where the next chunk begins: a word start at or after `from`, to overlap the
// previous chunk. Returns `end` (no overlap) when there is no suitable place.
function overlapStart(text, from, end) {
  for (let at = from; at < end; at++) {
    if (at === 0 || /\s/.test(text[at - 1])) return at;
  }
  return end;
}

// Splits one text into overlapping chunks of about `size` characters.
export function chunkText(text, { size = 500, overlap = 100 } = {}) {
  if (!Number.isInteger(size) || size < 1) throw new RangeError('size must be a positive whole number');
  if (!Number.isInteger(overlap) || overlap < 0 || overlap > size / 2) {
    throw new RangeError('overlap must be a whole number from 0 to half of size');
  }

  // The position where each piece ends.
  const ends = [];
  let position = 0;
  for (const piece of splitRecursively(text, size)) ends.push((position += piece.length));

  // Pack as many whole pieces into each chunk as will fit.
  const spans = [];
  let next = 0; // index of the first piece not yet used
  while (next < ends.length) {
    const previousEnd = spans.at(-1)?.end ?? 0;
    // Overlap, but leave room for at least one new piece.
    const from = Math.max(previousEnd - overlap, ends[next] - size, 0);
    const start = previousEnd === 0 ? 0 : overlapStart(text, from, previousEnd);

    while (next < ends.length && ends[next] - start <= size) next++;
    spans.push({ start, end: ends[next - 1] });
  }

  // Avoid a tiny last chunk: give its new text to the one before.
  if (spans.length > 1 && spans.at(-1).end - spans.at(-2).end < size / 5) {
    const last = spans.pop();
    spans.at(-1).end = last.end;
  }

  return spans.map(({ start, end }) => text.slice(start, end).trim()).filter(Boolean);
}

// Chunks each page separately, so every chunk has one correct page number.
export function generateChunks(pages, options) {
  return pages
    .flatMap(({ pageNumber, text }) => chunkText(text, options).map((chunk) => ({ pageNumber, text: chunk })))
    .map((chunk, chunkIndex) => ({ chunkIndex, ...chunk }));
}
