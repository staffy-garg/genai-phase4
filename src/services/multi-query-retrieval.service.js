// Rewrite, generate, search every query, then merge the results with
// Reciprocal Rank Fusion (RRF).

import { getMultiQuerySettings } from '../config/multi-query.js';
import { generateQueries } from './multi-query.service.js';
import { rewriteQuery } from './query-rewrite.service.js';
import { answerFrom, getMinScore, resolveRetrieval, retrieveFiltered } from './rag.service.js';

// The same chunk found by different queries has the same key.
export const chunkKey = (chunk) => `${chunk.documentId}#${chunk.chunkIndex ?? ''}`;

// lists: [{ query, results: [chunk, ...] }], each best first.
// A chunk earns 1 / (k + rank) from every list it appears in. Only ranks are
// used, so scores from different queries never need to be compared.
export function fuseResults(lists, k) {
  const chunks = new Map(); // in first-seen order

  for (const { query, results } of lists) {
    results.forEach(({ usedInAsk, ...chunk }, index) => {
      const key = chunkKey(chunk);
      const entry = chunks.get(key) ?? { ...chunk, rrfScore: 0, matchedQueries: [] };
      entry.score = Math.max(entry.score, chunk.score); // best similarity of any query
      entry.rrfScore += 1 / (k + index + 1);
      entry.matchedQueries.push({ query, rank: index + 1, score: chunk.score });
      chunks.set(key, entry);
    });
  }

  const deduplicated = [...chunks.values()];
  const ranked = [...deduplicated].sort((a, b) => b.rrfScore - a.rrfScore || b.score - a.score);
  return { deduplicated, ranked };
}

async function searchAll(queries, limit, filters) {
  const lists = [];
  // One at a time: the embedding model runs locally and uses one CPU.
  for (const query of queries) {
    lists.push({ query, results: await retrieveFiltered(query, limit, filters) });
  }
  return lists;
}

// options: { question, history, mode, filters, limit, multiQuery }, already validated.
export async function retrieveMultiQuery({ question, history, mode, filters: chosen, limit, multiQuery }) {
  const settings = getMultiQuerySettings();
  const finalLimit = limit ?? settings.finalLimit;
  const minScore = getMinScore();

  const rewrite = await rewriteQuery(question, history);
  const query = rewrite.rewrittenQuery;
  const plan = await resolveRetrieval(query, mode, chosen);

  const generation = await generateQueries(query, multiQuery ? settings.maxQueries : 0);
  const searchedQueries = [query, ...generation.queries];

  let filters = plan.filters;
  let lists = await searchAll(searchedQueries, settings.resultsPerQuery, filters);

  // Automatic filtering is a guess: if it found nothing relevant, search everything.
  const widened =
    plan.classification?.applied && !lists.some((list) => list.results.some((r) => r.usedInAsk));
  if (widened) {
    filters = {};
    lists = await searchAll(searchedQueries, settings.resultsPerQuery, filters);
  }

  const { deduplicated, ranked } = fuseResults(lists, settings.rrfK);
  const context = new Set(ranked.filter((chunk) => chunk.score >= minScore).slice(0, finalLimit));
  const total = lists.reduce((sum, list) => sum + list.results.length, 0);

  return {
    originalQuery: question,
    rewrittenQuery: query,
    rewrite: { status: rewrite.status, reason: rewrite.reason },
    multiQuery,
    generatedQueries: generation.queries,
    generationStatus: generation.status,
    searchedQueries,
    retrievalMode: plan.retrievalMode,
    classification: plan.classification && { ...plan.classification, widened: Boolean(widened) },
    appliedFilters: filters,
    settings: { ...settings, finalLimit, minScore },
    queryResults: lists,
    deduplicatedResults: deduplicated,
    duplicatesRemoved: total - deduplicated.length,
    rankedResults: ranked.map((chunk) => ({ ...chunk, usedInAsk: context.has(chunk) })),
  };
}

export async function answerEnhanced(options) {
  const retrieval = await retrieveMultiQuery(options);
  const documents = retrieval.rankedResults
    .filter((chunk) => chunk.usedInAsk)
    .map(({ usedInAsk, matchedQueries, rrfScore, ...document }) => document);

  // The rewritten question is standalone, so the answer needs no history.
  const result = await answerFrom(retrieval.rewrittenQuery, documents, { withSource: true });
  return { ...result, retrieval };
}
