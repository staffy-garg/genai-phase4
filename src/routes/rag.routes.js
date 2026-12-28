// RAG endpoints. Every path here is prefixed with /api/rag (see app.js).

import { Router } from 'express';
import {
  postAsk,
  postAskAdvanced,
  postAskEnhanced,
  postAskHybrid,
  postAskReranked,
  postSearchReranked,
  postSearchHybrid,
  postSearchMultiQuery,
  postRagSearch,
  postSearchAdvanced,
  getRagHealth,
} from '../controllers/rag.controller.js';

const router = Router();

router.post('/ask', postAsk);
router.post('/search', postRagSearch);
router.post('/search-advanced', postSearchAdvanced);
router.post('/ask-advanced', postAskAdvanced);
router.post('/search-multi-query', postSearchMultiQuery);
router.post('/ask-enhanced', postAskEnhanced);
router.post('/search-hybrid', postSearchHybrid);
router.post('/ask-hybrid', postAskHybrid);
router.post('/search-reranked', postSearchReranked);
router.post('/ask-reranked', postAskReranked);
router.get('/health', getRagHealth);

export default router;
