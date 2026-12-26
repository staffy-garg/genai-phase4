// Vector search endpoints. Every path here is prefixed with /api/vectors (see app.js).

import { Router } from 'express';
import { postIndex, postSearch, getVectorHealth } from '../controllers/vector.controller.js';

const router = Router();

router.post('/index', postIndex);
router.post('/search', postSearch);
router.get('/health', getVectorHealth);

export default router;
