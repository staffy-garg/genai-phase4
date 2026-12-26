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
import { getEmbeddingStatus } from './embedding.service.js';
import { checkHealth, searchDocuments } from './vector.service.js';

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

// GENERATION. documents must not be empty.
export async function generateAnswer(question, documents) {
  // Temperature 0: we want the documents repeated faithfully, not creativity.
  const parameters = { ...getDefaultParameters(), temperature: 0 };

  return generateReply(
    buildUserMessage(question, buildContext(documents)),
    parameters,
    RAG_SYSTEM_PROMPT
  );
}

// The whole workflow.
export async function answerQuestion(question, limit) {
  const documents = (await retrieve(question, limit))
    .filter((result) => result.usedInAsk)
    .map(({ usedInAsk, ...document }) => document);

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

  const { reply, model, usage, finishReason } = await generateAnswer(question, documents);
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
