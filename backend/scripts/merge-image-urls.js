
import { readFile, writeFile } from 'node:fs/promises';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';

const IMPORTED_CSV = new URL(
  '../data/russia2018_imported.csv',
  import.meta.url
);

const IMAGES_CSV = new URL(
  '../data/russia2018_image_urls.csv',
  import.meta.url
);

const OUTPUT_CSV = new URL(
  '../data/russia2018_merged.csv',
  import.meta.url
);

const MISSING_PHOTOS = new Set([32, 212, 432, 512, 572, 673]);

const imported = parse(await readFile(IMPORTED_CSV, 'utf8'), {
  columns: true,
  bom: true,
  skip_empty_lines: true
});

const images = parse(await readFile(IMAGES_CSV, 'utf8'), {
  columns: true,
  bom: true,
  skip_empty_lines: true
});

// Preserve sticker labels from imported listings.
const labelMap = new Map();

for (const row of imported) {
  const value = String(row.number ?? '').trim();

  if (!/^\d+$/.test(value)) continue;

  const number = Number(value);

  if (number < 0 || number > 681) continue;

  const label = String(row.label ?? '').trim();

  if (label && !labelMap.has(number)) {
    labelMap.set(number, label);
  }
}

// Match uploaded images by sticker number.
const imageMap = new Map();

for (const image of images) {
  const value = String(image.number ?? '').trim();
  const number = Number(value);
  const imageUrl = String(image.imageUrl ?? '').trim();

  if (
    !/^\d+$/.test(value) ||
    !Number.isInteger(number) ||
    number < 0 ||
    number > 681
  ) {
    throw new Error(`Invalid image sticker number: ${value}`);
  }

  if (!/^https:\/\//i.test(imageUrl)) {
    throw new Error(`Invalid image URL for sticker ${value}`);
  }

  if (imageMap.has(number)) {
    throw new Error(`Duplicate image URL for sticker ${number}`);
  }

  imageMap.set(number, imageUrl);
}

// Ensure all 676 expected photos were uploaded.
const expectedNumbers = Array.from(
  { length: 682 },
  (_, number) => number
).filter(number => !MISSING_PHOTOS.has(number));

const missingUploads = expectedNumbers.filter(
  number => !imageMap.has(number)
);

const unexpectedUploads = [...imageMap.keys()].filter(
  number => MISSING_PHOTOS.has(number)
);

if (missingUploads.length || unexpectedUploads.length) {
  throw new Error(
    `Missing uploads: ${missingUploads.join(', ') || 'none'}; ` +
    `unexpected uploads: ${unexpectedUploads.join(', ') || 'none'}`
  );
}

// Generate a clean inventory spreadsheet.
const merged = Array.from({ length: 682 }, (_, number) => {
  const imageUrl = imageMap.get(number) ?? '';
  const hasPhoto = Boolean(imageUrl);

  return {
    number: number === 0 ? '00' : String(number),
    label: labelMap.get(number) ?? '',
    sku: `RUS18-${String(number).padStart(3, '0')}`,
    upc: '',
    price: '1.99',
    quantity: hasPhoto ? '1' : '0',
    imageUrl,
    include: hasPhoto ? 'yes' : 'no'
  };
});

await writeFile(
  OUTPUT_CSV,
  stringify(merged, {
    header: true,
    columns: [
      'number',
      'label',
      'sku',
      'upc',
      'price',
      'quantity',
      'imageUrl',
      'include'
    ]
  })
);

console.log(`Imported rows: ${imported.length}`);
console.log(`Uploaded image URLs: ${imageMap.size}`);
console.log(`Merged rows: ${merged.length}`);
console.log('Default price: $1.99');
console.log('Default quantity: 1 (0 for missing photos)');
console.log('Saved: data/russia2018_merged.csv');
