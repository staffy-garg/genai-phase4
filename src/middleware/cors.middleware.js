// Lets the React frontend (a different origin) call this API from the browser.
// Only the origins listed in CORS_ORIGINS are allowed; other websites stay blocked.

const DEFAULT_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173';

export function cors(req, res, next) {
  const allowed = (process.env.CORS_ORIGINS || DEFAULT_ORIGINS).split(',').map((o) => o.trim());
  const { origin } = req.headers;
  res.vary('Origin');

  if (!origin || !allowed.includes(origin)) return next();

  res.set('Access-Control-Allow-Origin', origin);
  res.set('Access-Control-Expose-Headers', 'Retry-After');

  // The browser asks permission first ("preflight") before some requests.
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    return res.sendStatus(204);
  }
  next();
}
