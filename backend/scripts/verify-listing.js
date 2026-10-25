
import { resolve } from 'node:path';
import { previewListing } from '../src/listingService.js';

const filename = process.argv[2];

// node scripts/verify-listing.js data/payloads/russia2018/russia2018_part2.json

if (!filename) {
  throw new Error(
    'Usage: node scripts/verify-listing.js <listing.json>'
  );
}

const listingFile = resolve(filename);

try {
  console.log(`Verifying: ${listingFile}`);

  const result = await previewListing(listingFile);

  console.log('Verification successful.');
  console.log(JSON.stringify(result.verification, null, 2));
} catch (error) {
  console.error('Verification failed.');
  console.error(
    JSON.stringify(error.details ?? error.message, null, 2)
  );

  process.exitCode = 1;
}
