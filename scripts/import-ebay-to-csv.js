
import { mkdir, writeFile } from 'node:fs/promises';
import { stringify } from 'csv-stringify/sync';
import { getItem } from '../src/ebayClient.js';

const ITEM_IDS = ['206450853959', '206450855334', '206450856632'];
const OUTPUT = new URL('../data/russia2018_imported.csv', import.meta.url);

const FIRST_NUMBER = 0;
const LAST_NUMBER = 681;

const COLUMNS = [
  'sourceItemId',
  'sourceVariation',
  'number',
  'label',
  'price',
  'quantity',
  'imageUrl',
  'include',
  'status'
];

const asArray = value =>
  value == null ? [] : Array.isArray(value) ? value : [value];

function specifics(variation) {
  return asArray(variation.VariationSpecifics?.NameValueList)
    .map(entry =>
      `${entry.Name ?? ''}: ${asArray(entry.Value).join(' / ')}`
    )
    .filter(value => value !== ': ')
    .join(' | ');
}

function picturesByValue(item) {
  const result = new Map();

  for (const group of asArray(
    item.Variations?.Pictures?.VariationSpecificPictureSet
  )) {
    const url = asArray(group.PictureURL)[0] ?? '';

    for (const value of asArray(group.VariationSpecificValue)) {
      if (url) result.set(String(value), url);
    }
  }

  return result;
}

function parseStickerNumber(value) {
  const match = String(value).match(/^\s*#?(\d+)\b/);

  if (!match) return null;

  return {
    number: match[1],
    label: String(value)
      .slice(match[0].length)
      .replace(/^\s*[-.:]\s*/, '')
      .trim()
  };
}

const imported = new Map();
const unrecognized = [];

for (const itemId of ITEM_IDS) {
  const response = await getItem(itemId);
  const item = response.Item;

  if (!item) {
    throw new Error(`No Item returned for ${itemId}`);
  }

  const variations = asArray(item.Variations?.Variation);
  const images = picturesByValue(item);

  console.log(`${itemId}: ${variations.length} variations returned`);

  for (const variation of variations) {
    const pairs = asArray(
      variation.VariationSpecifics?.NameValueList
    );

    const primaryValue = String(
      asArray(pairs[0]?.Value)[0] ?? ''
    );

    const parsed = parseStickerNumber(primaryValue);

    const row = {
      sourceItemId: itemId,
      sourceVariation: specifics(variation),
      number: parsed?.number ?? '',
      label: parsed?.label ?? primaryValue,
      price: '',
      quantity: '',
      imageUrl: images.get(primaryValue) ?? '',
      include: 'yes',
      status: 'Imported'
    };

    if (!parsed) {
      unrecognized.push(row);
      continue;
    }

    const numericNumber = Number(parsed.number);

    if (numericNumber < FIRST_NUMBER || numericNumber > LAST_NUMBER) {
      unrecognized.push(row);
      continue;
    }

    if (imported.has(numericNumber)) {
      console.warn(
        `Duplicate sticker ${parsed.number} found in ${itemId}. ` +
        'Keeping the first occurrence.'
      );
      unrecognized.push({
        ...row,
        status: 'Duplicate - Review',
        include: 'no'
      });
      continue;
    }

    imported.set(numericNumber, row);
  }
}

// Generate the full collection for manual review.
const rows = [];

for (let number = FIRST_NUMBER; number <= LAST_NUMBER; number++) {
  if (imported.has(number)) {
    rows.push(imported.get(number));
    continue;
  }

  rows.push({
    sourceItemId: '',
    sourceVariation: '',
    number: number === 0 ? '00' : String(number),
    label: '',
    price: '',
    quantity: '0',
    imageUrl: '',
    include: 'no',
    status: 'Missing - Review'
  });
}

// Preserve unmatched and duplicate variations for manual review.
rows.push(...unrecognized);

await mkdir(
  new URL('../data/', import.meta.url),
  { recursive: true }
);

await writeFile(
  OUTPUT,
  stringify(rows, {
    header: true,
    columns: COLUMNS
  })
);

console.log(`Imported unique stickers: ${imported.size}`);
console.log(`Missing placeholders: ${682 - imported.size}`);
console.log(`Additional review rows: ${unrecognized.length}`);
console.log(`Total CSV rows: ${rows.length}`);
console.log('Saved to data/russia2018_imported.csv');
