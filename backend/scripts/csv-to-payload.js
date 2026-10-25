
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'csv-parse/sync';

// node scripts/csv-to-payload.js \
//   data/russia2018_listing-data.csv \
//   data/russia2018_config.json

// Usage:
// node scripts/csv-to-payload.js <csv> <config.json>

const csvPath = process.argv[2];
const configPath = process.argv[3];

if (!csvPath || !configPath) {
  throw new Error(
    'Usage: node scripts/csv-to-payload.js <csv> <config.json>'
  );
}

// Load listing configuration.
const config = JSON.parse(await readFile(configPath, 'utf8'));

const {
  collectionId,
  title,
  description,
  categoryId,
  batchSize = 250
} = config;

if (!/^[a-zA-Z0-9_-]+$/.test(collectionId ?? '')) {
  throw new Error('Invalid collectionId');
}

if (!title || !description || !categoryId) {
  throw new Error('Missing title, description, or categoryId');
}

if (
  !Number.isInteger(batchSize) ||
  batchSize < 1 ||
  batchSize > 250
) {
  throw new Error('batchSize must be between 1 and 250');
}

// Load CSV inventory.
const csv = await readFile(csvPath, 'utf8');

const rows = parse(csv, {
  columns: true,
  bom: true,
  skip_empty_lines: true,
  trim: true
});

const variations = [];
const seenNumbers = new Set();
const seenSkus = new Set();

for (const [index, row] of rows.entries()) {
  const number = String(row.number ?? '').trim();
  const label = String(row.label ?? '').trim();
  const sku = String(row.sku ?? '').trim();
  const upc = String(row.upc ?? '').trim();
  const price = String(row.price ?? '').trim();
  const quantity = String(row.quantity ?? '').trim();
  const imageUrl = String(row.imageUrl ?? '').trim();

  // Include all stickers, regardless of the include column
  // or whether quantity is zero.

  if (!/^\d+$/.test(number)) {
    throw new Error(`Row ${index + 2}: invalid sticker number`);
  }

  if (!sku) {
    throw new Error(`Row ${index + 2}: missing SKU`);
  }

  if (seenNumbers.has(Number(number))) {
    throw new Error(
      `Row ${index + 2}: duplicate sticker number ${number}`
    );
  }

  if (seenSkus.has(sku)) {
    throw new Error(
      `Row ${index + 2}: duplicate SKU ${sku}`
    );
  }

  if (
    !/^\d+(\.\d{1,2})?$/.test(price) ||
    Number(price) <= 0
  ) {
    throw new Error(`Row ${index + 2}: invalid price`);
  }

  if (!/^\d+$/.test(quantity)) {
    throw new Error(`Row ${index + 2}: invalid quantity`);
  }

  // Image URLs are optional.
  if (imageUrl && !/^https:\/\//i.test(imageUrl)) {
    throw new Error(`Row ${index + 2}: invalid image URL`);
  }

  // UPC is optional, but validate it if provided.
  if (upc && !/^\d{12}$/.test(upc)) {
    throw new Error(`Row ${index + 2}: invalid UPC`);
  }

  seenNumbers.add(Number(number));
  seenSkus.add(sku);

  variations.push({
    number,
    ...(label ? { label } : {}),
    sku,
    ...(upc ? { upc } : {}),
    price,
    quantity: Number(quantity),
    ...(imageUrl ? { imageUrl } : {})
  });
}

if (!variations.length) {
  throw new Error('No variations found in CSV.');
}

// Generate JSON payloads.
const outDir = path.resolve('data/payloads', collectionId);

await mkdir(outDir, { recursive: true });

let totalQuantity = 0;

for (
  let offset = 0;
  offset < variations.length;
  offset += batchSize
) {
  const batch = Math.floor(offset / batchSize) + 1;
  const batchTitle = `${title} Part ${batch}`;

  if (batchTitle.length > 80) {
    throw new Error(
      `Listing title exceeds 80 characters: ${batchTitle}`
    );
  }

  const batchVariations = variations.slice(
    offset,
    offset + batchSize
  );

  const payload = {
    title: batchTitle,
    description,
    categoryId,
    variations: batchVariations
  };

  const filename = `${collectionId}_part${batch}.json`;

  await writeFile(
    path.join(outDir, filename),
    JSON.stringify(payload, null, 2) + '\n'
  );

  const batchQuantity = batchVariations.reduce(
    (sum, variation) => sum + variation.quantity,
    0
  );

  totalQuantity += batchQuantity;

  console.log(
    `${filename}: ${batchVariations.length} variations, ` +
    `${batchQuantity} total units`
  );
}

console.log('\nGeneration complete.');
console.log(`Total variations: ${variations.length}`);
console.log(`Total inventory units: ${totalQuantity}`);
console.log(`Output directory: ${outDir}`);
console.log('No eBay listings were published.');
