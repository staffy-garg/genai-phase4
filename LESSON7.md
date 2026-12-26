# Lesson 7: Embeddings, Qdrant and semantic search

Setup, endpoint examples and error codes are in the [README](README.md#embeddings-and-semantic-search-lesson-7).

## How a text becomes a vector

Take `"How can I take a vacation?"`.

1. **Tokenize**: the text is split into small pieces (words or parts of words), each with a number.
2. **Model**: it produces one list of 384 numbers for every token, each influenced by the words around it.
3. **Mean pooling**: average those lists, position by position, into one list of 384.
4. **Normalize**: scale the list so its length is 1. Then only its direction matters.

The real result for that sentence starts like this:

```text
[ 0.0707, -0.0049, 0.0365, 0.0275, 0.0094, ... 379 more ]
```

No single number has a meaning you can read. The pattern as a whole does.

## How Qdrant finds similar documents

Cosine similarity measures the angle between two vectors. For vectors of length 1 it is: multiply them position by position and add the results. A tiny example with 2 numbers instead of 384:

```text
query      [0.6, 0.8]
leave doc  [0.8, 0.6]   0.6*0.8 + 0.8*0.6 = 0.96   similar
cake doc   [1.0, 0.0]   0.6*1.0 + 0.8*0.0 = 0.60   less similar
```

Qdrant returns the highest scores first. For large collections it uses an index (HNSW) so it does not have to compare against every vector.

Each stored **point** has an `id`, a `vector` and a `payload`. The vector is used to search; the payload is what you get back.

## New files and functions

### [config/qdrant.js](src/config/qdrant.js)
- `getCollectionName()` reads the collection name.
- `getQdrantClient()` creates the client once, on first use.

### [services/embedding.service.js](src/services/embedding.service.js)
- `getExtractor()` loads the model once. It stores the **promise**, so two requests arriving together do not load it twice. A failed load is forgotten so it can be retried.
- `embedText(text)` validates the text, runs the model, converts the `Float32Array` to an ordinary array and checks there are 384 numbers.
- `setExtractorLoader(loader)` lets tests use a fake model.

### [services/vector.service.js](src/services/vector.service.js)
- `toPointId(id)` turns `doc-1` into a UUID, because Qdrant does not accept arbitrary strings as IDs. The same input always gives the same UUID.
- `ensureCollection()` creates the collection only when it is missing.
- `indexDocuments(documents)` embeds each text and upserts the points.
- `searchDocuments(query, limit)` embeds the query and asks Qdrant for the closest points.
- `checkHealth()` asks Qdrant a small question.
- `toVectorError(error)` turns Qdrant errors into safe messages.

### [controllers/vector.controller.js](src/controllers/vector.controller.js)
- `postIndex` validates every document before any work starts, and removes repeated IDs.
- `postSearch` validates the query and limit.
- `getVectorHealth` returns the health result.

### [routes/vector.routes.js](src/routes/vector.routes.js) and [docker-compose.yml](docker-compose.yml)
The three URLs, and the Qdrant container. The named volume `qdrant_storage` keeps data when the container is removed.

### [test/vector.test.js](test/vector.test.js)
Run `npm test`. It uses a fake model and a fake Qdrant, so it checks your code, not the quality of search.

## Try it

1. Search for "holiday", "payday" and "home office". Which document wins, and with what score?
2. Re-index `doc-2` with new text, then search again.
3. Index two similar leave policies and compare their scores.
4. Add an optional `minScore` to search. What value suits your documents?
5. Add an optional `category` filter using Qdrant's `filter` option.
