
import { readFile } from 'node:fs/promises';

import { config } from './config.js';
import {
  verifyFixedPriceItem,
  addFixedPriceItem
} from './ebayClient.js';

import {
  validateListing,
  buildListingItem
} from './listingBuilder.js';

const LISTING_FILE = new URL('../test-listing.json', import.meta.url);
const DEFAULTS_FILE = new URL('../listing-defaults.json', import.meta.url);

async function loadJson(file) {
  const contents = await readFile(file, 'utf8');
  return JSON.parse(contents);
}

async function prepareListing({ forPublish = false } = {}) {
  const listing = await loadJson(LISTING_FILE);

  // Validate before sending anything to eBay.
  validateListing(listing, { forPublish });

  // Read reusable settings locally instead of calling GetItem.
  const defaults = await loadJson(DEFAULTS_FILE);

  return buildListingItem(listing, defaults);
}

export async function previewListing() {
  const item = await prepareListing();

  const verification = await verifyFixedPriceItem(item);

  return {
    published: false,
    verification
  };
}

export async function publishListing(confirmation) {
  if (confirmation !== config.listing.publishConfirmation) {
    const error = new Error(
      `Confirmation required: ${config.listing.publishConfirmation}`
    );

    error.status = 400;
    throw error;
  }

  const item = await prepareListing({ forPublish: true });

  // Verify before creating a live listing.
  const verification = await verifyFixedPriceItem(item);

  const result = await addFixedPriceItem(item);

  if (!result.ItemID) {
    throw new Error('eBay did not return an item ID after publishing.');
  }

  return {
    published: true,
    itemId: result.ItemID,
    url: `https://www.ebay.com/itm/${result.ItemID}`,
    result,
    verification
  };
}
