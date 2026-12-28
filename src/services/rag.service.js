// Retrieval-Augmented Generation: find relevant documents, then let Groq answer from them.
// Retrieval and generation are separate functions, so each can be tested alone.

import { getGroqModel } from '../config/groq.js';
import { getDefaultParameters, readNumber } from '../config/llm.js';
import { getCollectionName } from '../config/qdrant.js';
import {
  NOT_FOUND_ANSWER,
  RAG_SYSTEM_PROMPT,
  buildContext,
  buildUserMessage,
  readCitations,
} from '../prompts/rag.js';
import { generateReply } from './ai.service.js';
import { understandQuestion } from './query-understanding.service.js';
import { getEmbeddingStatus } from './embedding.service.js';
import { checkHealth, countPoints, searchChunks, searchDocuments } from './vector.service.js';
import { AppError } from '../middleware/error.middleware.js';

// Matches scoring below this are treated as not relevant. It suits short test
// documents with this embedding model; tune it for your own data.
export function getMinScore() {
  return readNumber('RAG_MIN_SCORE', 0.15, { min: -1, max: 1 });
}

// RETRIEVAL. searchDocuments embeds the question and searches Qdrant.
// usedInAsk marks the documents that are relevant enough to be sent to Groq.
export async function retrieve(question, limit) {
  const minScore = getMinScore();
  const results = await searchDocuments(question, limit);

  return results.map((result) => ({ ...result, usedInAsk: result.score >= minScore }));
}

// Retrieval with optional metadata filters (already validated).
export async function retrieveFiltered(question, limit, filters) {
  // Say so when the chosen document does not exist, instead of finding nothing.
  if (filters.documentId && (await countPoints({ documentId: filters.documentId })) === 0) {
    throw new AppError(404, 'Document not found');
  }

  const minScore = getMinScore();
  const results = await searchChunks(question, limit, filters);

  return results.map((result) => ({ ...result, usedInAsk: result.score >= minScore }));
}

// Decides which filters to use.
// mode "all": no filters. "manual": the caller's filters. "automatic": Groq picks
// categories, unless the caller chose filters, which always win.
export async function resolveRetrieval(question, mode, chosen) {
  const manual = mode !== 'all' && Object.keys(chosen).length > 0;

  if (mode !== 'automatic' || manual) {
    const filters = mode === 'all' ? {} : chosen;
    return { retrievalMode: mode === 'automatic' ? 'manual' : mode, filters, classification: null };
  }

  const { classification, filters } = await understandQuestion(question);
  return { retrievalMode: 'automatic', filters, classification };
}

// Single-query retrieval (Lesson 10).
export async function retrieveByMode(question, limit, mode, chosen) {
  const plan = await resolveRetrieval(question, mode, chosen);
  let results = await retrieveFiltered(question, limit, plan.filters);
  if (!plan.classification) return { ...plan, results };

  // A wrong guess must not hide the answer: if nothing relevant matched, search everything.
  let filters = plan.filters;
  const widened = plan.classification.applied && !results.some((result) => result.usedInAsk);
  if (widened) {
    filters = {};
    results = await retrieveFiltered(question, limit, filters);
  }

  return { ...plan, filters, classification: { ...plan.classification, widened }, results };
}

// GENERATION. documents must not be empty.
export async function generateAnswer(question, documents, contextOptions) {
  // Temperature 0: we want the documents repeated faithfully, not creativity.
  const parameters = { ...getDefaultParameters(), temperature: 0 };

  return generateReply(
    buildUserMessage(question, buildContext(documents, contextOptions)),
    parameters,
    RAG_SYSTEM_PROMPT
  );
}

const relevant = (results) =>
  results.filter((result) => result.usedInAsk).map(({ usedInAsk, ...document }) => document);

// Answers from the given chunks. Shared by the normal and the filtered workflow.
export async function answerFrom(question, documents, contextOptions) {
  // Nothing relevant: answer without calling Groq, so it cannot make something up.
  if (documents.length === 0) {
    return {
      answer: NOT_FOUND_ANSWER,
      sources: [],
      metadata: {
        retrievedDocuments: 0,
        answerFound: false,
        sourcesCited: false,
        model: null,
        usage: null,
      },
    };
  }

  const { reply, model, usage, finishReason } = await generateAnswer(question, documents, contextOptions);
  const { answer, cited } = readCitations(reply, documents);
  const answerFound = answer !== NOT_FOUND_ANSWER;
  const sourcesCited = answerFound && cited.length > 0;

  // Sources are the documents the model cited. If it cited none, we return all
  // that it was given and say so with sourcesCited: false.
  // If there is no answer, there are no sources.
  let sources = [];
  if (answerFound) sources = sourcesCited ? cited : documents;

  return {
    answer,
    sources,
    metadata: {
      retrievedDocuments: documents.length,
      answerFound,
      sourcesCited,
      model,
      usage,
      finishReason,
    },
  };
}

export async function answerQuestion(question, limit) {
  return answerFrom(question, relevant(await retrieve(question, limit)));
}

// The same workflow with metadata filters, plus details about what was retrieved.
export async function answerFiltered(question, limit, mode, chosen) {
  const { results: chunks, ...plan } = await retrieveByMode(question, limit, mode, chosen);
  const documents = relevant(chunks);
  const result = await answerFrom(question, documents, { withSource: true });

  return {
    ...result,
    ...plan,
    retrieval: {
      limit,
      minScore: getMinScore(),
      retrievedCount: chunks.length,
      usedCount: documents.length,
      chunks,
    },
  };
}

// Reports each dependency. It does not call Groq or load the embedding model.
export async function checkRagHealth() {
  let qdrant;
  try {
    const { collectionExists } = await checkHealth();
    qdrant = { status: 'ok', collection: getCollectionName(), collectionExists };
  } catch {
    qdrant = { status: 'unreachable' };
  }

  // "not_loaded" is normal: the model loads on the first request that needs it.
  const embedding = { status: getEmbeddingStatus() };

  // Only says whether the settings exist. The key itself is never returned.
  let groq;
  try {
    const model = getGroqModel();
    groq = { status: process.env.GROQ_API_KEY?.trim() ? 'configured' : 'not_configured', model };
  } catch {
    groq = { status: 'not_configured' };
  }

  const healthy =
    qdrant.status === 'ok' && embedding.status !== 'failed' && groq.status === 'configured';

  return { status: healthy ? 'ok' : 'degraded', dependencies: { qdrant, embedding, groq } };
}
