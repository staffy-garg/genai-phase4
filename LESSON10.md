# Lesson 10: Metadata filtering

Setup, API and test steps are in [README.md](README.md#metadata-filtering-lesson-10). This file explains the code.

## Follow one filtered question

1. `src/routes/rag.routes.js` sends `POST /api/rag/ask-advanced` to `postAskAdvanced`.
2. `src/utils/filters.js` checks the input. It builds a new object with only `category` and `documentId`, so a client can never pass its own database query.
3. `src/services/rag.service.js` (`retrieveFiltered`) checks that a chosen document exists.
4. `src/services/vector.service.js` embeds the question, creates any missing payload index and sends vector **and** filter to Qdrant in one query.
5. Chunks below the minimum score are dropped. If none are left, Groq is not called.
6. `src/prompts/rag.js` builds the context. File names are escaped, because a user chose them and they could contain misleading text.

## Why filter inside Qdrant?

Suppose the 5 most similar chunks are all from IT and you want HR. Filtering afterwards would leave nothing. Filtering during the search returns the 5 most similar **HR** chunks.

## A filter narrows, it does not judge relevance

Ask about annual leave with the IT filter and you still get IT chunks, with low scores. Use the Retrieval Inspector to see this, and tune `RAG_MIN_SCORE` if weak chunks reach the model.

## Exercises

1. Run the same question with and without the HR filter in the Inspector. Which scores change?
2. Raise `RAG_MIN_SCORE` to 0.3 and repeat the IT filter experiment.
3. Open `http://localhost:6333/dashboard` and find the two indexes under your collection's payload schema.
4. Add a `Legal` category. Which two files must change?
5. Add a `fileType` filter: validation, index and dropdown.

## Automatic category detection

Setup and API: [README.md](README.md#automatic-category-detection).

1. `query-understanding.service.js` asks Groq for JSON matching a schema.
2. `parseClassification` treats the reply as untrusted input. One invented category rejects the whole reply.
3. The **backend**, not the model, builds the filter from the validated names.
4. `retrieveByMode` in `rag.service.js` applies the mode and widens the search if the filter found nothing relevant.

The idea to remember: a model may **suggest**, but your code **decides**, and every failure leads to the safe default.

### Exercises

1. Set `AUTO_FILTER_MIN_CONFIDENCE=0.99` and repeat the password question. What changes?
2. Set `AUTO_FILTER_INCLUDE_GENERAL=false` and ask about onboarding. Why is the answer different?
3. Find a question that is classified wrongly. How would you improve the category descriptions?
