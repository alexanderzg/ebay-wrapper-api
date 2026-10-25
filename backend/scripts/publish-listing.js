
import { resolve } from 'node:path';
import { publishListing } from '../src/listingService.js';
import { config } from '../src/config.js';

// node scripts/publish-listing.js \
//   data/payloads/russia2018/russia2018_part1.json \
//   "PUBLISH TEST LISTING"

const filename = process.argv[2];
const confirmation = process.argv[3];

if (!filename) {
  throw new Error(
    'Usage: node scripts/publish-listing.js <listing.json> <confirmation>'
  );
}

if (confirmation !== config.listing.publishConfirmation) {
  throw new Error('Invalid publishing confirmation.');
}

const listingFile = resolve(filename);

console.log(`Publishing: ${listingFile}`);

try {
  const result = await publishListing(confirmation, listingFile);

  console.log('\nListing published successfully!');
  console.log(`Item ID: ${result.itemId}`);
  console.log(`URL: ${result.url}`);
} catch (error) {
  console.error('\nPublishing failed:');
  console.error(
    JSON.stringify(error.details ?? error.message, null, 2)
  );

  process.exitCode = 1;
}
