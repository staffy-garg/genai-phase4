// Reads the Groq settings from environment variables and creates the SDK client.

import Groq from 'groq-sdk';
import { AppError } from '../middleware/error.middleware.js';

let client;

// Returns a required environment variable, or throws a safe error.
function requireEnv(name) {
  const value = process.env[name]?.trim();

  if (!value) {
    // This tells you, in the terminal, exactly what is missing.
    console.error(`Missing environment variable: ${name}`);
    throw new AppError(503, 'AI service is not configured on the server', { expose: true });
  }

  return value;
}

// The client is created on first use, not at startup, so the Lesson 1 endpoints
// keep working even when no API key has been set.
export function getGroqClient() {
  if (!client) {
    client = new Groq({
      apiKey: requireEnv('GROQ_API_KEY'),
      timeout: 30 * 1000, // give up on one attempt after 30 seconds
      maxRetries: 2, // the SDK retries network errors, 429 and 5xx by itself
    });
  }

  return client;
}

export function getGroqModel() {
  return requireEnv('GROQ_MODEL');
}
