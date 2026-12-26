// Controllers hold the logic for each endpoint:
// read the request, validate it, and send a response.

import { readFileSync } from 'node:fs';
import { getRequiredString, sendSuccess } from '../utils/http.js';

// Read the name and version from package.json so they are defined in one place only.
const packageJson = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8')
);

export function getWelcome(req, res) {
  sendSuccess(res, { message: 'Welcome to the Generative AI Learning API' });
}

export function getHealth(req, res) {
  sendSuccess(res, { status: 'ok', timestamp: new Date().toISOString() });
}

export function getAbout(req, res) {
  sendSuccess(res, {
    name: packageJson.name,
    version: packageJson.version,
    techStack: ['Node.js', 'Express 5', 'JavaScript (ES Modules)', 'Groq API', 'dotenv', 'nodemon'],
  });
}

export function postMessage(req, res) {
  const message = getRequiredString(req.body, 'message');

  sendSuccess(res, { reply: `You said: ${message}` });
}

// Note: this only counts text. Real AI summarization is a later step.
export function postSummarize(req, res) {
  const text = getRequiredString(req.body, 'text');

  // [...text] counts an emoji as one character; text.length would count it as two.
  const characterCount = [...text].length;

  // Trim first, then split on any run of spaces, tabs or new lines.
  const wordCount = text.trim().split(/\s+/).length;

  sendSuccess(res, { characterCount, wordCount });
}
