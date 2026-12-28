// Writes alternative phrasings of a query. It never throws: on any problem the
// list is empty and only the original query is searched.

import { getQueryTimeoutMs } from '../config/multi-query.js';
import { MULTI_QUERY_SCHEMA, MULTI_QUERY_SYSTEM_PROMPT } from '../prompts/query-rewrite.js';
import { addsNumbers, cleanQuery, queryKey } from '../utils/queries.js';
import { generateJson } from './ai.service.js';

// Returns { status, queries } with at most maxQueries new, distinct queries.
export async function generateQueries(query, maxQueries) {
  if (maxQueries === 0) return { status: 'disabled', queries: [] };

  let reply;
  try {
    reply = await generateJson(query, MULTI_QUERY_SYSTEM_PROMPT, MULTI_QUERY_SCHEMA, {
      timeout: getQueryTimeoutMs(),
    });
  } catch (error) {
    console.error(`Query generation failed: ${error.statusCode ?? error.name}`);
    return { status: 'unavailable', queries: [] };
  }

  let list;
  try {
    list = JSON.parse(reply).queries;
  } catch {
    list = null;
  }
  if (!Array.isArray(list)) return { status: 'invalid', queries: [] };

  const seen = new Set([queryKey(query)]);
  const queries = [];
  for (const item of list) {
    const candidate = cleanQuery(item);
    if (!candidate || addsNumbers(candidate, query) || seen.has(queryKey(candidate))) continue;
    seen.add(queryKey(candidate));
    queries.push(candidate);
    if (queries.length === maxQueries) break;
  }

  return { status: queries.length ? 'ok' : 'invalid', queries };
}
