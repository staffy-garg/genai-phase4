// RAG endpoints. Every path here is prefixed with /api/rag (see app.js).

import { Router } from 'express';
import {
  postAsk,
  postAskAdvanced,
  postRagSearch,
  postSearchAdvanced,
  getRagHealth,
} from '../controllers/rag.controller.js';

const router = Router();

router.post('/ask', postAsk);
router.post('/search', postRagSearch);
router.post('/search-advanced', postSearchAdvanced);
router.post('/ask-advanced', postAskAdvanced);
router.get('/health', getRagHealth);

export default router;
