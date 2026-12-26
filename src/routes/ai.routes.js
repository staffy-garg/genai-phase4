// AI endpoints. Every path here is prefixed with /api/ai (see app.js).

import { Router } from 'express';
import { postChat, getModels, getConfig } from '../controllers/ai.controller.js';
import {
  postPromptTest,
  postTemplateTest,
  postPromptChain,
} from '../controllers/prompt.controller.js';
import { postContentGenerator } from '../controllers/content.controller.js';
import {
  postChatWithHistory,
  postChatStream,
  getConversationById,
  deleteConversationById,
} from '../controllers/chat.controller.js';

const router = Router();

router.post('/chat', postChat);
router.get('/models', getModels);
router.get('/config', getConfig);
router.post('/prompt-test', postPromptTest);
router.post('/template-test', postTemplateTest);
router.post('/prompt-chain', postPromptChain);
router.post('/content-generator', postContentGenerator);
router.post('/chat-with-history', postChatWithHistory);
router.post('/chat-stream', postChatStream);
router.get('/conversations/:id', getConversationById);
router.delete('/conversations/:id', deleteConversationById);

export default router;
