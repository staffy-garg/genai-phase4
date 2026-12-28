// Hybrid retrieval, then a cross-encoder picks the best of the candidates.

import { getRerankSettings } from '../config/reranker.js';
import { retrieveHybrid } from './hybrid-retrieval.service.js';
import { answerFrom } from './rag.service.js';
import { rerank } from './reranker.service.js';

// The same text stored twice (a document uploaded twice) would waste a place.
function unique(chunks) {
  const seen = new Set();
  return chunks.filter((chunk) => {
    const key = chunk.text.trim().replace(/\s+/g, ' ').toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
}

// options: the hybrid options plus { rerank, candidateLimit }. "limit" is the number
// of chunks to keep after reranking.
export async function retrieveReranked({ rerank: wanted, limit, candidateLimit: requested, ...options }) {
  const settings = getRerankSettings();
  const finalLimit = limit ?? settings.finalLimit;
  const candidateLimit = requested ?? Math.max(settings.candidateLimit, finalLimit);

  const started = Date.now();
  const { denseResults, sparseResults, fusedResults, ...retrieval } = await retrieveHybrid({
    ...options,
    limit: candidateLimit,
    candidates: candidateLimit,
  });
  const retrievalMs = Date.now() - started;

  const initialCandidates = fusedResults.map((chunk, i) => ({ ...chunk, initialRank: i + 1 }));
  // Same relevance gate as ask-hybrid, so an unrelated question still abstains.
  const candidates = unique(initialCandidates.filter((chunk) => chunk.usedInAsk));
  const query = settings.query === 'rewritten' ? retrieval.rewrittenQuery : retrieval.originalQuery;

  let status = 'applied';
  let reason = null;
  let ranked = [];
  let truncated = 0;
  const rerankStarted = Date.now();

  if (!settings.enabled || !wanted) {
    status = 'disabled';
    reason = settings.enabled ? 'Reranking was turned off for this request.' : 'Reranking is turned off on the server.';
  } else if (candidates.length === 0) {
    status = 'skipped';
    reason = 'No relevant candidates were retrieved.';
  } else {
    try {
      const result = await rerank(query, candidates, settings);
      ranked = result.ranked.map((chunk, i) => ({ ...chunk, rerankRank: i + 1 }));
      truncated = result.truncated;
    } catch (error) {
      status = 'failed';
      reason = `${error.message}. The initial ranking was used.`;
      console.warn(`Reranking fallback: ${error.message}`);
    }
  }
  const rerankMs = status === 'applied' || status === 'failed' ? Date.now() - rerankStarted : 0;
  if (status === 'applied') {
    console.log(`Reranked ${ranked.length} chunk(s) in ${rerankMs} ms (${truncated} truncated)`);
  }

  return {
    ...retrieval,
    reranking: {
      status,
      reason,
      model: settings.model,
      query,
      candidateLimit,
      finalLimit,
      batchSize: settings.batchSize,
      maxTokens: settings.maxTokens,
      scored: ranked.length,
      truncated,
      timeMs: rerankMs,
    },
    timings: { retrievalMs, rerankMs },
    initialCandidates,
    rerankedCandidates: ranked,
    // Without a reranked list, the initial order decides.
    finalChunks: (status === 'applied' ? ranked : candidates).slice(0, finalLimit),
  };
}

export async function answerReranked(options) {
  const retrieval = await retrieveReranked(options);
  const documents = retrieval.finalChunks.map(({ usedInAsk, ...document }) => document);

  const result = await answerFrom(retrieval.rewrittenQuery, documents, { withSource: true });
  return { ...result, retrieval };
}
