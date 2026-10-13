
import { Router } from 'express';
import { readFile } from 'node:fs/promises';

import {
  createAuthorizationUrl,
  validateOAuthState,
  exchangeAuthorizationCode
} from './auth.js';

import {
  getItem,
  uploadSiteHostedPicture
} from './ebayClient.js';

import {
  previewListing,
  publishListing
} from './listingService.js';

const router = Router();

function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

// OAuth: Start authorization.
router.get('/auth/start', (req, res) => {
  res.redirect(createAuthorizationUrl());
});

// OAuth: Handle eBay callback.
router.get('/callback', asyncHandler(async (req, res) => {
  if (!validateOAuthState(req.query.state)) {
    return res.status(400).json({
      error: 'Invalid or expired OAuth state.'
    });
  }

  const result = await exchangeAuthorizationCode(req.query.code);

  // Never expose refresh tokens in the HTTP response.
  // Save the token securely before using this route in production.
  if (result.refreshToken) {
    console.warn(
      'A new refresh token was issued. Secure persistence is not configured.'
    );
  }

  res.json({
    success: true,
    message: 'OAuth authorization completed.'
  });
}));

// OAuth: Exchange a code manually through Postman.
router.post('/auth/exchange', asyncHandler(async (req, res) => {
  const result = await exchangeAuthorizationCode(req.body?.code);

  if (result.refreshToken) {
    console.warn(
      'A new refresh token was issued. Secure persistence is not configured.'
    );
  }

  res.json({
    success: true,
    message: 'Authorization code exchanged successfully.'
  });
}));

// Retrieve an existing eBay listing.
router.get('/api/trading/item/:itemId', asyncHandler(async (req, res) => {
  const result = await getItem(req.params.itemId);
  res.json({ GetItemResponse: result });
}));

// Upload the two existing test images.
router.post('/api/trading/upload-test-images', asyncHandler(async (req, res) => {
  const filenames = [
    'sticker-001.jpg',
    'sticker-002.jpg'
  ];

  const results = [];

  for (const filename of filenames) {
    const image = await readFile(
      new URL(`../images/${filename}`, import.meta.url)
    );

    const response = await uploadSiteHostedPicture(
      filename,
      image
    );

    const url = response.SiteHostedPictureDetails?.FullURL;

    if (!url) {
      throw new Error(
        `eBay did not return an image URL for ${filename}.`
      );
    }

    results.push({
      filename,
      url
    });
  }

  res.json({
    success: true,
    images: results
  });
}));

// Verify listing without publishing.
router.post('/api/trading/preview-listing', asyncHandler(async (req, res) => {
  const result = await previewListing();
  res.json(result);
}));

// Publish a live eBay listing.
router.post('/api/trading/publish-listing', asyncHandler(async (req, res) => {
  const result = await publishListing(req.body?.confirm);
  res.json(result);
}));

export default router;
