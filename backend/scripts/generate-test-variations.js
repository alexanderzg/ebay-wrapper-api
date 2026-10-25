
import fs from 'node:fs';

const count = Number(process.argv[2] || 250);

if (![120, 121, 250].includes(count)) {
  throw new Error('Use 120, 121, or 250 variations.');
}

const file = './test-listing.json';
const listing = JSON.parse(fs.readFileSync(file, 'utf8'));

// Reuse the two images already uploaded to eBay.
const images = listing.variations
  .slice(0, 2)
  .map(v => v.imageUrl);

if (images.length !== 2 || images.some(url => !url)) {
  throw new Error('Two existing image URLs are required.');
}

// Sample countries for testing variation labels.
const countries = [
  'Brazil',
  'Argentina',
  'Peru',
  'Mexico',
  'Germany',
  'Spain',
  'France',
  'Portugal'
];

// Generate variations with number, label, price,
// quantity, and image.
listing.variations = Array.from({ length: count }, (_, i) => {
  const number = String(i + 1).padStart(3, '0');
  const country = countries[i % countries.length];

  return {
    number,
    label: `Player ${number} (${country})`,
    price: '0.99',
    quantity: 1,
    imageUrl: images[i % images.length]
  };
});

fs.writeFileSync(
  file,
  JSON.stringify(listing, null, 2)
);

console.log(`Generated ${count} variations with labels.`);
console.log('Sample variation:', listing.variations[0]);
