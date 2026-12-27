// Asks Groq which categories a question is about, and validates the reply.
// It NEVER throws: if anything goes wrong the caller searches everything.

import { toCategory } from '../config/categories.js';
import { getClassifierTimeoutMs, getMinConfidence, includeGeneral } from '../config/query-understanding.js';
import { CLASSIFIER_SCHEMA, CLASSIFIER_SYSTEM_PROMPT } from '../prompts/classifier.js';
import { generateJson } from './ai.service.js';

// Returns a clean copy of the model's reply, or null if anything is wrong with it.
export function parseClassification(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }

  const { categories, searchScope, confidence, reason } = data ?? {};
  if (!Array.isArray(categories) || !['filtered', 'all'].includes(searchScope)) return null;
  if (typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1)) return null;

  const known = categories.map(toCategory);
  if (known.includes(null)) return null; // an invented category: trust none of it

  return {
    categories: [...new Set(known)],
    searchScope,
    confidence,
    reason: typeof reason === 'string' ? reason.slice(0, 300) : '',
  };
}

// Returns { classification, filters }. filters holds only our own category names.
export async function understandQuestion(question) {
  const threshold = getMinConfidence();
  const fallback = (status) => ({
    classification: { status, categories: [], confidence: null, reason: '', threshold, applied: false },
    filters: {},
  });

  let result;
  try {
    const reply = await generateJson(question, CLASSIFIER_SYSTEM_PROMPT, CLASSIFIER_SCHEMA, {
      timeout: getClassifierTimeoutMs(),
    });
    result = parseClassification(reply);
  } catch (error) {
    console.error(`Query classification failed: ${error.statusCode ?? error.name}`);
    return fallback('unavailable');
  }
  if (!result) return fallback('invalid');

  const { categories, searchScope, confidence, reason } = result;
  const applied = searchScope === 'filtered' && categories.length > 0 && confidence >= threshold;
  const used = applied && includeGeneral() ? [...new Set([...categories, 'General'])] : categories;

  return {
    classification: { status: 'ok', categories, confidence, reason, threshold, applied },
    filters: !applied ? {} : used.length === 1 ? { category: used[0] } : { categories: used },
  };
}
