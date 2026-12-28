// Dense (meaning) + sparse (keyword) search, fused by Qdrant.

import { getHybridSettings } from '../config/hybrid.js';
import { AppError } from '../middleware/error.middleware.js';
import { rewriteQuery } from './query-rewrite.service.js';
import { answerFrom, getMinScore, resolveRetrieval } from './rag.service.js';
import { countPoints, searchHybrid } from './vector.service.js';

const WARNINGS = {
  disabled: 'Hybrid search is turned off on the server, so only vector search was used.',
  noIndex: 'The collection has no sparse vectors yet, so only vector search was used. Run "npm run reindex:sparse".',
  partial: 'Some chunks have no sparse vector yet and can only be found by vector search. Run "npm run reindex:sparse".',
  noTerms: 'The question has no searchable keywords, so only vector search was used.',
};

const keyOf = (chunk) => chunk.pointId;

// Runs the three searches and adds each branch's rank and score to the fused
// list. A branch that did not return a chunk leaves null: nothing is invented.
async function search(query, filters, settings) {
  const found = await searchHybrid(query, filters, settings);
  const place = (list) => new Map(list.map((chunk, i) => [keyOf(chunk), { rank: i + 1, score: chunk.score }]));
  const dense = place(found.dense);
  const sparse = place(found.sparse);
  const minScore = getMinScore();

  const fused = found.fused.map((chunk) => {
    const d = dense.get(keyOf(chunk));
    const s = sparse.get(keyOf(chunk));
    return {
      ...chunk,
      // With one branch only, there is nothing to fuse.
      fusionScore: found.hasSparse ? chunk.score : null,
      denseScore: d?.score ?? null,
      denseRank: d?.rank ?? null,
      sparseScore: s?.score ?? null,
      sparseRank: s?.rank ?? null,
      // Relevant enough for the model: close in meaning, or shares a keyword.
      usedInAsk: (d?.score ?? -Infinity) >= minScore || s !== undefined,
    };
  });

  return { ...found, fused };
}

// options: { question, history, mode, filters, limit, fusion, rewrite }, validated.
export async function retrieveHybrid({ question, history, mode, filters: chosen, limit, fusion, rewrite, candidates = 0 }) {
  const configured = getHybridSettings();
  const settings = {
    ...configured,
    // Reranking asks for more candidates than hybrid search returns by itself.
    denseLimit: Math.max(configured.denseLimit, candidates),
    sparseLimit: Math.max(configured.sparseLimit, candidates),
    finalLimit: limit ?? configured.finalLimit,
    fusion: fusion ?? configured.fusion,
  };

  const rewritten = rewrite
    ? await rewriteQuery(question, history)
    : { rewrittenQuery: question, status: 'disabled', reason: 'Rewriting was turned off.' };
  const query = rewritten.rewrittenQuery;
  const plan = await resolveRetrieval(query, mode, chosen);
  if (plan.filters.documentId && (await countPoints({ documentId: plan.filters.documentId })) === 0) {
    throw new AppError(404, 'Document not found');
  }

  let filters = plan.filters;
  let found = await search(query, filters, settings);
  const widened = plan.classification?.applied && !found.fused.some((chunk) => chunk.usedInAsk);
  if (widened) {
    filters = {};
    found = await search(query, filters, settings);
  }

  let warning = null;
  if (!settings.enabled) warning = WARNINGS.disabled;
  else if (!found.coverage.configured) warning = WARNINGS.noIndex;
  else if (found.coverage.withSparse < found.coverage.total) warning = WARNINGS.partial;
  else if (!found.hasTerms) warning = WARNINGS.noTerms;

  return {
    originalQuery: question,
    rewrittenQuery: query,
    rewrite: { status: rewritten.status, reason: rewritten.reason },
    strategy: found.hasSparse ? 'hybrid' : 'vector',
    fusion: found.hasSparse ? settings.fusion : null,
    warning,
    retrievalMode: plan.retrievalMode,
    classification: plan.classification && { ...plan.classification, widened: Boolean(widened) },
    appliedFilters: filters,
    settings: { ...settings, minScore: getMinScore() },
    sparseCoverage: found.coverage,
    denseResults: found.dense,
    sparseResults: found.sparse,
    fusedResults: found.fused,
  };
}

export async function answerHybrid(options) {
  const retrieval = await retrieveHybrid(options);
  const documents = retrieval.fusedResults
    .filter((chunk) => chunk.usedInAsk)
    .map(({ usedInAsk, ...document }) => document);

  const result = await answerFrom(retrieval.rewrittenQuery, documents, { withSource: true });
  return { ...result, retrieval };
}
