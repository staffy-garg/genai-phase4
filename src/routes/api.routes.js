// Maps URLs and HTTP methods to controller functions.
// Every path here is prefixed with /api (see app.js).

import { Router } from 'express';
import {
  getHealth,
  getAbout,
  postMessage,
  postSummarize,
} from '../controllers/api.controller.js';

const router = Router();

router.get('/health', getHealth);
router.get('/about', getAbout);
router.post('/message', postMessage);
router.post('/summarize', postSummarize);

export default router;
