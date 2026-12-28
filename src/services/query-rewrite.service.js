// Rewrites a question into a standalone search query. It never throws: if
// anything goes wrong, the original question is used.

import { getQueryTimeoutMs } from '../config/multi-query.js';
import { REWRITE_SCHEMA, REWRITE_SYSTEM_PROMPT, buildRewriteMessage } from '../prompts/query-rewrite.js';
import { addsNumbers, cleanQuery } from '../utils/queries.js';
import { generateJson } from './ai.service.js';

export async function rewriteQuery(question, history = []) {
  const keep = (status, reason) => ({ originalQuery: question, rewrittenQuery: question, reason, status });

  // Without history there is nothing to resolve, so do not spend a Groq request.
  if (history.length === 0) return keep('skipped', 'No conversation history, so no rewrite was needed.');

  let reply;
  try {
    reply = await generateJson(buildRewriteMessage(question, history), REWRITE_SYSTEM_PROMPT, REWRITE_SCHEMA, {
      timeout: getQueryTimeoutMs(),
    });
  } catch (error) {
    console.error(`Query rewriting failed: ${error.statusCode ?? error.name}`);
    return keep('unavailable', 'Rewriting is unavailable, so the original question was used.');
  }

  let data;
  try {
    data = JSON.parse(reply);
  } catch {
    data = null;
  }
  const rewritten = cleanQuery(data?.rewrittenQuery);
  if (!rewritten || addsNumbers(rewritten, question, ...history.map((m) => m.content))) {
    return keep('invalid', 'The rewrite was unusable, so the original question was used.');
  }

  return {
    originalQuery: question,
    rewrittenQuery: rewritten,
    reason: typeof data.reason === 'string' ? data.reason.slice(0, 300) : '',
    status: 'ok',
  };
}
