// Creates and configures the Express application.
// It does not start the server (server.js does that), which keeps the app easy to test.

import express from 'express';
import apiRoutes from './routes/api.routes.js';
import aiRoutes from './routes/ai.routes.js';
import vectorRoutes from './routes/vector.routes.js';
import ragRoutes from './routes/rag.routes.js';
import documentRoutes from './routes/document.routes.js';
import { cors } from './middleware/cors.middleware.js';
import { getWelcome } from './controllers/api.controller.js';
import { notFoundHandler, errorHandler } from './middleware/error.middleware.js';

const app = express();

// Middleware runs in the order it is registered, so the order below matters.

// 0. Allow the frontend's origin to call the API.
app.use(cors);

// 1. Parse JSON request bodies into req.body.
app.use(express.json());

// 2. Routes.
app.get('/', getWelcome);
app.use('/api', apiRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/vectors', vectorRoutes);
app.use('/api/rag', ragRoutes);
app.use('/api/documents', documentRoutes);

// 3. Reached only if no route above matched.
app.use(notFoundHandler);

// 4. Handles every error. It must be registered last.
app.use(errorHandler);

export default app;
