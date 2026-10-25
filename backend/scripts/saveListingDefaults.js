
import { writeFile } from 'node:fs/promises';

import { config } from '../src/config.js';
import { getItem } from '../src/ebayClient.js';

const OUTPUT_FILE = new URL(
  '../listing-defaults.json',
  import.meta.url
);

async function main() {
  const response = await getItem(config.ebay.referenceItemId);
  const item = response.Item;

  if (!item) {
    throw new Error('eBay did not return the reference listing.');
  }

  const defaults = {
    ConditionID: item.ConditionID,
    ConditionDescriptors: item.ConditionDescriptors,
    Country: item.Country,
    DispatchTimeMax: item.DispatchTimeMax,
    Location: item.Location,
    PostalCode: item.PostalCode,
    Site: item.Site,
    ShippingDetails: item.ShippingDetails,
    ReturnPolicy: item.ReturnPolicy
  };

  const requiredFields = [
    'ConditionID',
    'Country',
    'DispatchTimeMax',
    'Location',
    'PostalCode',
    'Site',
    'ShippingDetails'
  ];

  for (const field of requiredFields) {
    if (defaults[field] === undefined || defaults[field] === null) {
      throw new Error(`Reference listing is missing ${field}.`);
    }
  }

  // Remove optional fields that eBay did not return.
  for (const [key, value] of Object.entries(defaults)) {
    if (value === undefined) {
      delete defaults[key];
    }
  }

  await writeFile(
    OUTPUT_FILE,
    JSON.stringify(defaults, null, 2) + '\n',
    { encoding: 'utf8', flag: 'wx' }
  );

  console.log('Saved listing-defaults.json successfully.');
  console.log(`Source listing: ${config.ebay.referenceItemId}`);
}

main().catch(error => {
  console.error('Failed to save listing defaults:', error.message);
  process.exitCode = 1;
});
