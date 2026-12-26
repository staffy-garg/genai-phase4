// Entry point: loads environment variables and starts the HTTP server.

// This import must stay first, so that .env values are available in process.env
// before any other file is loaded.
import 'dotenv/config';
import app from './src/app.js';

const PORT = process.env.PORT || 3000;

// Express 5 passes startup errors (such as "port already in use") to this callback.
app.listen(PORT, (error) => {
  if (error) {
    console.error(`Failed to start server: ${error.message}`);
    process.exit(1);
  }

  console.log(`Server running at http://localhost:${PORT}`);
});
