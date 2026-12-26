// Helpers for Server-Sent Events (SSE).

import { once } from 'node:events';

// Sends the status line and headers. After this, the status code cannot change.
export function startSse(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no', // asks proxies such as nginx not to hold chunks back
  });
}

// Writes one event. The blank line (the second "\n") marks the end of the event.
// JSON.stringify turns new lines inside the text into "\n", so data stays on one line.
// Returns false when the client is reading slowly and Node is buffering.
export function writeEvent(res, event, data) {
  return res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// Like writeEvent, but waits for a slow client to catch up before continuing.
export async function sendEvent(res, event, data, signal) {
  if (!writeEvent(res, event, data)) {
    await once(res, 'drain', { signal });
  }
}
