// Scores how well each chunk answers a question, with a cross-encoder that runs
// on this machine. The score is the model's raw output (a logit): higher means
// more relevant, it can be negative, and it is NOT a similarity or a probability.

import { AutoModelForSequenceClassification, AutoTokenizer } from '@huggingface/transformers';

// The text-classification pipeline cannot be used: with one output it reports 1
// for every pair. So the tokenizer and model are called directly.
async function loadModel(modelId) {
  const [tokenizer, model] = await Promise.all([
    AutoTokenizer.from_pretrained(modelId),
    AutoModelForSequenceClassification.from_pretrained(modelId, { dtype: 'fp32' }),
  ]);

  return async function scorePairs(query, texts, maxTokens) {
    const inputs = tokenizer(texts.map(() => query), {
      text_pair: texts,
      padding: true,
      truncation: true,
      max_length: maxTokens,
    });
    const truncated = closeTruncated(inputs, tokenizer.sep_token_id);
    const { logits } = await model(inputs);
    return { scores: Array.from(logits.data), truncated };
  };
}

// Truncation cuts off the closing [SEP] token the model was trained with. Puts it
// back on every row that was cut, and returns how many rows that was.
export function closeTruncated({ input_ids: ids, attention_mask: mask }, sepId) {
  const [rows, length] = ids.dims;
  let truncated = 0;
  for (let row = 0; row < rows; row++) {
    const last = (row + 1) * length - 1;
    // A padded row ends in padding; only a full row can have been cut.
    if (Number(mask.data[last]) === 1 && Number(ids.data[last]) !== sepId) {
      ids.data[last] = BigInt(sepId);
      truncated++;
    }
  }
  return truncated;
}

let load = loadModel;
// The PROMISE is stored, so requests arriving while the model loads share one load.
let loaded; // { modelId, promise }
let status = 'not_loaded'; // 'loading', 'ready' or 'failed'

export const getRerankerStatus = () => status;

// Lets the automated tests use a fake model instead of downloading the real one.
export function setRerankerLoader(loader) {
  load = loader ?? loadModel;
  loaded = undefined;
  status = 'not_loaded';
}

async function getScorer(modelId) {
  if (loaded?.modelId !== modelId) {
    status = 'loading';
    const started = Date.now();
    const promise = load(modelId).then(
      (scorer) => {
        status = 'ready';
        console.log(`Reranker ${modelId} loaded in ${Date.now() - started} ms`);
        return scorer;
      },
      (error) => {
        status = 'failed';
        loaded = undefined; // try again on the next request
        console.error(`Reranker failed to load: ${error.message}`);
        throw new Error('The reranker model could not be loaded');
      }
    );
    loaded = { modelId, promise };
  }
  return loaded.promise;
}

// Returns the chunks with "rerankScore", best first. Throws if the model cannot be
// loaded, fails or is too slow: the caller keeps its own ranking then.
export async function rerank(query, chunks, { model, batchSize, maxTokens, timeoutMs }) {
  if (chunks.length === 0) return { ranked: [], truncated: 0 };

  let timer;
  let expired = false;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      reject(new Error(`Reranking took longer than ${timeoutMs} ms`));
    }, timeoutMs);
  });

  async function score() {
    const scorer = await getScorer(model); // a slow first download carries on after a timeout
    const scores = [];
    let truncated = 0;
    for (let i = 0; i < chunks.length && !expired; i += batchSize) {
      const texts = chunks.slice(i, i + batchSize).map((chunk) => chunk.text);
      let result;
      try {
        result = await scorer(query, texts, maxTokens);
      } catch (error) {
        console.error(`Reranking failed: ${error.message}`);
        throw new Error('The reranker model could not score the chunks');
      }
      if (result.scores.length !== texts.length || !result.scores.every(Number.isFinite)) {
        throw new Error('The reranker model returned unexpected scores');
      }
      scores.push(...result.scores);
      truncated += result.truncated;
    }
    return { scores, truncated };
  }

  try {
    const { scores, truncated } = await Promise.race([score(), timeout]);
    const ranked = chunks
      .map((chunk, i) => ({ ...chunk, rerankScore: scores[i] }))
      .sort((a, b) => b.rerankScore - a.rerankScore); // stable: ties keep their order
    return { ranked, truncated };
  } finally {
    clearTimeout(timer);
  }
}
