
import 'dotenv/config';
import express from 'express';

import routes from './src/routes.js';
import { config } from './src/config.js';
import { EbayApiError } from './src/ebayClient.js';

const app = express();

app.disable('x-powered-by');

app.use(express.json({ limit: '1mb' }));

// Application routes.
app.use(routes);

// Unknown endpoints.
app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.path}`
  });
});

// Centralized error handling.
app.use((error, req, res, next) => {
  const status =
    error instanceof EbayApiError
      ? 502
      : Number.isInteger(error.status) &&
          error.status >= 400 &&
          error.status < 600
        ? error.status
        : error instanceof SyntaxError && error.status === 400
          ? 400
          : 500;

  console.error({
    method: req.method,
    path: req.path,
    status,
    error: error.message
  });

  res.status(status).json({
    error:
      status >= 500
        ? 'An error occurred while processing the request.'
        : error.message,

    ...(error instanceof EbayApiError && {
      ebay: {
        callName: error.callName,
        details: error.details
      }
    })
  });
});

app.listen(config.port, () => {
  console.log(
    `eBay Listing API listening on http://localhost:${config.port}`
  );
});

export default app;
