# Lesson 13: Reranking

Setup, API examples and fallback behaviour are in the README under "Reranking (Lesson 13)".

## The idea

Retrieval must be fast over every chunk, so it compares ready-made vectors. A cross-encoder reads the question and a chunk together, which is slower but can judge the match more closely, so it is used only on a shortlist.

## Read the code in this order

1. `src/services/reranker.service.js` - load the model once, score pairs, time out
2. `src/services/reranked-retrieval.service.js` - candidates, rerank, fallback
3. `src/config/reranker.js` - settings
4. `src/controllers/rag.controller.js` - the two endpoints

## Exercises

1. Run `npm run reranker:check` and change the sentences.
2. In the Reranking tab, find a chunk that moved up. Why did the model prefer it?
3. Compare "How long must a password be?" with "How many characters must a password contain?".
4. Set `RERANK_TIMEOUT_MS=1` and check that answers still arrive.
