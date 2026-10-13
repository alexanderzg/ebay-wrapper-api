import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';

// Usage: node scripts/csv-to-payload.js data/russia2018_edited.csv
const inputPath = process.argv[2];
if (!inputPath) throw new Error('Provide an edited CSV path.');
const title = process.env.LISTING_TITLE;
const description = process.env.LISTING_DESCRIPTION;
const categoryId = process.env.LISTING_CATEGORY_ID ?? '261328';
if (!title || !description) throw new Error('Set LISTING_TITLE and LISTING_DESCRIPTION environment variables.');
const csv = await readFile(inputPath, 'utf8');
const rows = parse(csv, { columns: true, bom: true, skip_empty_lines: true, trim: true });
const variations = [];
const seen = new Set();
for (const [index, row] of rows.entries()) {
  if (String(row.include ?? 'yes').toLowerCase() === 'no') continue;
  const number = String(row.number ?? '').trim();
  const label = String(row.label ?? '').trim();
  const price = String(row.price ?? '').trim();
  const quantity = String(row.quantity ?? '').trim();
  if (!number || !/^\d+$/.test(number)) throw new Error(`Row ${index + 2}: invalid or missing number`);
  if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0) throw new Error(`Row ${index + 2}: invalid price`);
  if (!/^\d+$/.test(quantity)) throw new Error(`Row ${index + 2}: invalid quantity`);
  const key = `${number}. ${label}`;
  if (seen.has(key)) throw new Error(`Row ${index + 2}: duplicate variation ${key}`);
  seen.add(key);
  const imageUrl = String(row.imageUrl ?? '').trim();
  if (imageUrl && !/^https:\/\//i.test(imageUrl)) throw new Error(`Row ${index + 2}: image URL must be HTTPS`);
  variations.push({ number, ...(label ? { label } : {}), price, quantity: Number(quantity), ...(imageUrl ? { imageUrl } : {}) });
}
if (!variations.length) throw new Error('No included variations.');
const outDir = new URL('../data/payloads/', import.meta.url);
await mkdir(outDir, { recursive: true });
for (let offset = 0; offset < variations.length; offset += 250) {
  const batch = Math.floor(offset / 250) + 1;
  const payload = { title: `${title} Part ${batch}`, description, categoryId, variations: variations.slice(offset, offset + 250) };
  const filename = `russia2018_part${batch}.json`;
  await writeFile(new URL(filename, outDir), JSON.stringify(payload, null, 2) + '\n');
  console.log(`${filename}: ${payload.variations.length} variations`);
}
console.log('Generated JSON files only; nothing was published.');
