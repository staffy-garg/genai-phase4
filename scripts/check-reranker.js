// Downloads the reranker (first run only), then checks that it ranks sensibly.
// Uses no Groq and no Qdrant.  Run with: npm run reranker:check

import 'dotenv/config';
import { getRerankSettings } from '../src/config/reranker.js';
import { rerank } from '../src/services/reranker.service.js';

const question = 'How long must a password be?';
const chunks = [
  'Employees receive 18 days of annual leave each calendar year.',
  'Do not share your password with anyone or write it down.',
  'Passwords must contain at least 14 characters.',
  'The office kitchen is cleaned every Friday afternoon.',
].map((text) => ({ text }));

try {
  const settings = { ...getRerankSettings(), timeoutMs: 300000 }; // allow for the download
  console.log(`Model: ${settings.model}`);
  await rerank(question, chunks.slice(0, 1), settings); // load
  const started = Date.now();
  const { ranked } = await rerank(question, chunks, settings);
  console.log(`Question: ${question}  (scored in ${Date.now() - started} ms)`);
  for (const { text, rerankScore } of ranked) console.log(`${rerankScore.toFixed(3).padStart(8)}  ${text}`);
  if (ranked[0].text !== chunks[2].text) throw new Error('The expected chunk was not ranked first');
  console.log('OK');
} catch (error) {
  console.error(`FAILED: ${error.message}`);
  process.exitCode = 1;
}
