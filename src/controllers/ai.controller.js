// Handles the HTTP side of the AI endpoints: validate, call the service, respond.

import { getGroqModel } from '../config/groq.js';
import { PROVIDER, getDefaultParameters } from '../config/llm.js';
import { AppError } from '../middleware/error.middleware.js';
import { generateReply, listModels } from '../services/ai.service.js';
import { getRequiredString, sendSuccess } from '../utils/http.js';
import { getParameters } from '../utils/parameters.js';

const MAX_MESSAGE_LENGTH = 4000; // characters

// These functions are async. Express 5 sends any error they throw to errorHandler.
export async function postChat(req, res) {
  const message = getRequiredString(req.body, 'message').trim();

  if (message.length > MAX_MESSAGE_LENGTH) {
    throw new AppError(400, `Field "message" must be at most ${MAX_MESSAGE_LENGTH} characters`);
  }

  const parameters = getParameters(req.body);

  const { reply, model, usage } = await generateReply(message, parameters);

  sendSuccess(res, { message, reply, model, usage, parameters });
}

// Returns non-secret settings only. Never add the API key here.
export function getConfig(req, res) {
  const defaults = getDefaultParameters();

  sendSuccess(res, {
    provider: PROVIDER,
    model: getGroqModel(),
    defaultTemperature: defaults.temperature,
    defaultMaxCompletionTokens: defaults.maxCompletionTokens,
    defaultTopP: defaults.topP,
  });
}

export async function getModels(req, res) {
  const models = await listModels();

  sendSuccess(res, { count: models.length, models });
}
