import fs from 'node:fs';
import path from 'node:path';

const baseDir = path.join(
  process.env.HOME,
  'Desktop/Panini/Russia 2018'
);

const fixedDir = path.join(baseDir, 'fixed');
const outputDir = path.join(baseDir, 'renamed');

const missing = new Set([32, 212, 432, 512, 572, 673]);

const originalFiles = fs.readdirSync(baseDir)
  .filter(name => /^IMG_\d+\.JPG$/.test(name))
  .map(name => path.join(baseDir, name));

const fixedFiles = fs.readdirSync(fixedDir)
  .filter(name => /^IMG_\d+\.jpg$/i.test(name))
  .map(name => path.join(fixedDir, name));

const files = [...originalFiles, ...fixedFiles];

function imageNumber(file) {
  return Number(path.basename(file).match(/^IMG_(\d+)/)[1]);
}

files.sort((a, b) => imageNumber(a) - imageNumber(b));

const stickerNumbers = Array.from(
  { length: 682 },
  (_, i) => i
).filter(number => !missing.has(number));

if (files.length !== stickerNumbers.length) {
  throw new Error(
    `Expected ${stickerNumbers.length} photos, found ${files.length}`
  );
}

const imageIds = files.map(imageNumber);

if (new Set(imageIds).size !== imageIds.length) {
  throw new Error('Duplicate IMG numbers detected. Nothing copied.');
}

fs.mkdirSync(outputDir, { recursive: true });

if (fs.readdirSync(outputDir).length > 0) {
  throw new Error('Output folder is not empty. Nothing copied.');
}

files.forEach((file, index) => {
  const number = stickerNumbers[index];
  const label = number === 0 ? '00' : String(number);

  const newName = `russia-2018-${label}.jpg`;

  fs.copyFileSync(file, path.join(outputDir, newName));

  console.log(`${path.basename(file)} → ${newName}`);
});

console.log(`\nSuccessfully copied ${files.length} photos.`);
console.log(`Output: ${outputDir}`);