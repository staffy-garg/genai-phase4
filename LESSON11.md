# Lesson 11: Query rewriting and multi-query retrieval

Setup, API and test steps are in [README.md](README.md#query-rewriting-and-multi-query-retrieval-lesson-11). This file is a reading guide.

1. `services/query-rewrite.service.js`: standalone query from question and history.
2. `services/multi-query.service.js`: up to three other phrasings.
3. `utils/queries.js`: checks on model-written queries.
4. `services/multi-query-retrieval.service.js`: runs the pipeline; `fuseResults` is RRF.
5. `services/rag.service.js`: `resolveRetrieval` picks the filters, shared with Lesson 10.

Two ideas to keep: every optional model step has a safe fallback, and more queries raise the chance of finding a passage but do not prove it is relevant.

## Exercises

1. In the Inspector, find a chunk ranked higher by RRF than by similarity score. Why?
2. Set `RRF_K=1` and compare the ranking.
3. Set `MULTI_QUERY_MAX_QUERIES=0`. Which Groq request is saved?
4. Calculate by hand the RRF score of a chunk ranked 3rd in two lists with k = 60.
