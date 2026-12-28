# Lesson 12: Hybrid search

Setup, API examples and migration steps are in the README under "Hybrid search (Lesson 12)".

## The idea

An embedding captures what a sentence is about, so it can blur exact things such as a code or a number. A keyword index matches those exactly but knows nothing about meaning. Running both and merging the lists covers each one's weak spot.

**Reciprocal Rank Fusion (RRF)** merges by position, not by score, because a cosine score (0 to 1) and a BM25 score (often above 5) cannot be added. A chunk near the top of both lists wins.

## Read the code in this order

1. `src/services/sparse.service.js` - text to word indices and weights
2. `src/services/vector.service.js` - storing both vectors, searching, reindexing
3. `src/services/hybrid-retrieval.service.js` - the whole pipeline
4. `src/controllers/rag.controller.js` - request checks and responses

## Exercises

1. Search "VPN" in the Hybrid comparison tab. Why is the sparse list shorter than the dense list?
2. Ask a question that uses none of the document's words. Which list finds the answer?
3. Compare `rrf` and `dbsf` for the same question with `search-hybrid`.
4. Change `HYBRID_RRF_K` from 60 to 2 and watch how much the first positions count.
