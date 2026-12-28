// Checks for search queries written by the model. They are untrusted input.

import { MAX_QUERY_LENGTH } from '../config/multi-query.js';

// One line of plain text within the length limit, or null.
export function cleanQuery(value) {
  if (typeof value !== 'string') return null;
  const query = value.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
  return query && query.length <= MAX_QUERY_LENGTH ? query : null;
}

// Used to spot queries that differ only in case, punctuation or spacing.
export const queryKey = (query) => query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const numbers = (value) => value.match(/\d+/g) ?? [];

// True when the query has a number that none of the source texts mention.
export function addsNumbers(query, ...sources) {
  const known = new Set(sources.flatMap(numbers));
  return numbers(query).some((number) => !known.has(number));
}
