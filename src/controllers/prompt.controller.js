// HTTP handling for the prompt engineering endpoints.

import { AppError } from '../middleware/error.middleware.js';
import { TEMPLATES } from '../prompts/templates.js';
import { generateReply } from '../services/ai.service.js';
import { runSummaryChain } from '../services/prompt-chain.service.js';
import { getLimitedString, sendSuccess } from '../utils/http.js';
import { getParameters } from '../utils/parameters.js';

const MAX_SYSTEM_PROMPT_LENGTH = 2000;
const MAX_MESSAGE_LENGTH = 4000;

export async function postPromptTest(req, res) {
  const systemPrompt = getLimitedString(req.body, 'systemPrompt', MAX_SYSTEM_PROMPT_LENGTH);
  const message = getLimitedString(req.body, 'message', MAX_MESSAGE_LENGTH);
  const parameters = getParameters(req.body, ['systemPrompt', 'message']);

  const result = await generateReply(message, parameters, systemPrompt);

  sendSuccess(res, { systemPrompt, message, ...result, parameters });
}

export async function postTemplateTest(req, res) {
  const name = getLimitedString(req.body, 'template', 50);
  const message = getLimitedString(req.body, 'message', MAX_MESSAGE_LENGTH);
  const parameters = getParameters(req.body, ['template', 'message']);

  // Object.hasOwn stops names such as "constructor", which every object inherits.
  if (!Object.hasOwn(TEMPLATES, name)) {
    throw new AppError(400, `Unknown template. Available: ${Object.keys(TEMPLATES).join(', ')}`);
  }

  const result = await generateReply(message, parameters, TEMPLATES[name].systemPrompt);

  sendSuccess(res, { template: name, message, ...result, parameters });
}

export async function postPromptChain(req, res) {
  const text = getLimitedString(req.body, 'text', MAX_MESSAGE_LENGTH);
  const parameters = getParameters(req.body, ['text']);

  const result = await runSummaryChain(text, parameters);

  sendSuccess(res, { text, ...result, parameters });
}
