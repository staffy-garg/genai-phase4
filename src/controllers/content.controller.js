// HTTP handling for the content generator.

import { AppError } from '../middleware/error.middleware.js';
import { CONTENT_TYPES, TONES, buildSystemPrompt, buildUserMessage } from '../prompts/content.js';
import { generateReply } from '../services/ai.service.js';
import { getLimitedString, sendSuccess } from '../utils/http.js';
import { getParameters } from '../utils/parameters.js';

const TEXT_FIELDS = ['contentType', 'topic', 'tone', 'targetAudience'];

function checkChoice(value, field, choices) {
  if (!choices.includes(value)) {
    throw new AppError(400, `Field "${field}" must be one of: ${choices.join(', ')}`);
  }
}

export async function postContentGenerator(req, res) {
  const contentType = getLimitedString(req.body, 'contentType', 50);
  const topic = getLimitedString(req.body, 'topic', 500);
  const tone = getLimitedString(req.body, 'tone', 50);
  const targetAudience = getLimitedString(req.body, 'targetAudience', 200);
  const parameters = getParameters(req.body, TEXT_FIELDS);

  checkChoice(contentType, 'contentType', Object.keys(CONTENT_TYPES));
  checkChoice(tone, 'tone', TONES);

  const { reply, model, usage, finishReason } = await generateReply(
    buildUserMessage(topic, targetAudience),
    parameters,
    buildSystemPrompt(contentType, tone)
  );

  sendSuccess(res, {
    content: reply,
    model,
    contentType,
    tone,
    targetAudience,
    usage,
    finishReason,
    parameters,
  });
}
