# Lesson 9: Document processing and chunking

The ingestion flow, formats, metadata and Postman steps are in the [README](README.md#document-ingestion-lesson-9).

## The code, file by file

### [upload.middleware.js](src/middleware/upload.middleware.js)
`uploadSingleFile` runs Multer before the controller. The file arrives as `req.file.buffer` (bytes in memory) and nothing is written to disk.

### [extraction.service.js](src/services/extraction.service.js)
- `detectType` checks the extension and the file's first bytes. Renaming `virus.exe` to `notes.pdf` does not get past it.
- `extractPdf`, `extractDocx`, `extractTxt` all return the same shape: `{ pageCount, pages: [{ pageNumber, text }] }`. The rest of the pipeline does not care which format it was.
- `cleanText` tidies spacing without removing words.
- `extractDocument` runs these in order and rejects files with no real text.

### [chunking.service.js](src/services/chunking.service.js)
- `splitRecursively` cuts only what is too big, using the most natural boundary first.
- `chunkText` packs the pieces into chunks and adds overlap.
- `generateChunks` does this per page and numbers the chunks.

### [document.service.js](src/services/document.service.js)
- `ingestDocument` runs the pipeline.
- `saveChunks` works in batches. One model, loaded once, embeds 16 chunks in one call.
- `listDocumentRecords`, `getDocumentRecord`, `deleteDocument` rebuild documents from chunk payloads.

### Changes to earlier files
- `embedding.service.js`: new `embedTexts`; `embedText` is now a batch of one.
- `vector.service.js`: functions to upsert, count, scroll and delete; search hides unfinished documents.

## Why "indexing" then "ready"?

Qdrant has no transaction across batches. If batch 3 of 5 fails, batches 1 and 2 are already stored. Marking chunks `indexing` until all are saved means search never returns half a document, even if the server crashes.

## See chunking for yourself

```bash
node -e "import('./src/services/chunking.service.js').then(m => console.log(m.chunkText('First sentence here. Second sentence here. Third one.', { size: 45, overlap: 20 })))"
```

## Practice exercises

1. Upload a real PDF. Read its chunks in the Qdrant dashboard (http://localhost:6333/dashboard). Do any break in awkward places?
2. Set `CHUNK_SIZE` to 200, then 1500. Delete and re-upload each time, ask the same five questions and compare the sources.
3. Set `CHUNK_OVERLAP` to 0. Find a fact that now falls across two chunks.
4. Add `POST /api/documents/preview` that extracts and chunks a file but stores nothing.
5. Count tokens with the model's tokenizer and report how many each chunk has.
6. Add a `documentId` filter to `/api/rag/ask` so a question can be limited to one file.
