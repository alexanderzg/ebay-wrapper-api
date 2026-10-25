import { readFile, readdir, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { stringify } from 'csv-stringify/sync';
import { uploadSiteHostedPicture } from '../src/ebayClient.js';

const IMAGE_DIR = path.join(
  process.env.HOME,
  'Desktop/Panini/Russia 2018/renamed'
);

const OUTPUT = new URL('../data/russia2018_image_urls.csv', import.meta.url);

const EXPECTED_COUNT = 676;
const MISSING = new Set([32, 212, 432, 512, 572, 673]);

// Already uploaded successfully during testing.
const FIRST_IMAGE_URL =
  'https://i.ebayimg.com/00/s/MTYwMFgxMjAw/z/tIcAAeSw96Nqzv2T/$_1.JPG?set_id=8800005007';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const files = (await readdir(IMAGE_DIR))
  .filter(name => /^russia-2018-(00|[1-9]\d*)\.jpg$/i.test(name))
  .sort((a, b) => {
    const num = name => Number(name.match(/russia-2018-(\d+)/i)[1]);
    return num(a) - num(b);
  });

const expectedNumbers = Array.from(
  { length: 682 },
  (_, i) => i
).filter(n => !MISSING.has(n));

const actualNumbers = files.map(name =>
  Number(name.match(/russia-2018-(\d+)/i)[1])
);

if (
  files.length !== EXPECTED_COUNT ||
  actualNumbers.some((n, i) => n !== expectedNumbers[i])
) {
  throw new Error('Photo count or sticker sequence is incorrect.');
}

await mkdir(new URL('../data/', import.meta.url), { recursive: true });

// Resume from previously saved URLs, if any.
let rows = [];

try {
  const { parse } = await import('csv-parse/sync');
  rows = parse(await readFile(OUTPUT, 'utf8'), {
    columns: true,
    skip_empty_lines: true
  });
} catch (error) {
  if (error.code !== 'ENOENT' && error.code !== 'ERR_MODULE_NOT_FOUND') {
    throw error;
  }

  if (error.code === 'ERR_MODULE_NOT_FOUND') {
    throw new Error('Install csv-parse first: npm install csv-parse');
  }
}

const uploaded = new Map(rows.map(row => [row.filename, row.imageUrl]));

if (!uploaded.has('russia-2018-00.jpg')) {
  rows.push({
    number: '00',
    filename: 'russia-2018-00.jpg',
    imageUrl: FIRST_IMAGE_URL
  });
  uploaded.set('russia-2018-00.jpg', FIRST_IMAGE_URL);
}

async function saveProgress() {
  const sorted = [...rows].sort(
    (a, b) => Number(a.number) - Number(b.number)
  );

  const csv = stringify(sorted, {
    header: true,
    columns: ['number', 'filename', 'imageUrl']
  });

  const temp = new URL('../data/russia2018_image_urls.csv.tmp', import.meta.url);

  await writeFile(temp, csv);
  await rename(temp, OUTPUT);
}

await saveProgress();

let successful = 0;
let failed = 0;

for (const [index, filename] of files.entries()) {
  if (uploaded.has(filename)) {
    console.log(`[${index + 1}/676] SKIP ${filename}`);
    continue;
  }

  try {
    const image = await readFile(path.join(IMAGE_DIR, filename));
    const response = await uploadSiteHostedPicture(filename, image);

    const imageUrl = response.SiteHostedPictureDetails?.FullURL;

    if (!imageUrl) {
      throw new Error('eBay returned no image URL.');
    }

    const number = filename.match(/russia-2018-(\d+)\.jpg/i)[1];

    rows.push({ number, filename, imageUrl });
    uploaded.set(filename, imageUrl);

    await saveProgress();

    successful++;

    console.log(`[${index + 1}/676] OK ${filename}`);

    await sleep(500);
  } catch (error) {
    failed++;
    console.error(
      `FAILED ${filename}:`,
      error.details ?? error.message
    );
  }
}

console.log('\nFinished.');
console.log(`New uploads: ${successful}`);
console.log(`Failed: ${failed}`);
console.log(`Total URLs saved: ${uploaded.size}/676`);
console.log('Saved to data/russia2018_image_urls.csv');