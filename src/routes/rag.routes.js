// RAG endpoints. Every path here is prefixed with /api/rag (see app.js).

import { Router } from 'express';
import { postAsk, postRagSearch, getRagHealth } from '../controllers/rag.controller.js';

const router = Router();

router.post('/ask', postAsk);
router.post('/search', postRagSearch);
router.get('/health', getRagHealth);

export default router;
