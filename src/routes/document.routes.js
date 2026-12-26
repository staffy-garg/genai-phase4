// Document endpoints. Every path here is prefixed with /api/documents (see app.js).

import { Router } from 'express';
import {
  postUpload,
  getDocuments,
  getDocument,
  getChunks,
  removeDocument,
} from '../controllers/document.controller.js';
import { uploadSingleFile } from '../middleware/upload.middleware.js';

const router = Router();

router.post('/upload', uploadSingleFile, postUpload);
router.get('/', getDocuments);
router.get('/:id', getDocument);
router.get('/:id/chunks', getChunks);
router.delete('/:id', removeDocument);

export default router;
