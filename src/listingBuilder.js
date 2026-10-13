
import { config } from './config.js';

const VARIATION_ASPECT = 'Number';

export function variationLabel(variation) {
  const number = String(variation.number);

  return variation.label
    ? `${number}. ${variation.label}`
    : number;
}

export function validateListing(listing, { forPublish = false } = {}) {
  if (!listing || typeof listing !== 'object') {
    throw new Error('Listing data must be an object.');
  }

  if (typeof listing.title !== 'string' || !listing.title.trim()) {
    throw new Error('Listing title is required.');
  }

  if (
    typeof listing.description !== 'string' ||
    !listing.description.trim()
  ) {
    throw new Error('Listing description is required.');
  }

  if (!/^\d+$/.test(String(listing.categoryId ?? ''))) {
    throw new Error('A valid category ID is required.');
  }

  if (
    !Array.isArray(listing.variations) ||
    listing.variations.length < 1 ||
    listing.variations.length > config.listing.maxVariations
  ) {
    throw new Error(
      `Listing must contain between 1 and ${config.listing.maxVariations} variations.`
    );
  }

  if (
    forPublish &&
    listing.variations.length !== config.listing.requiredPublishVariations
  ) {
    throw new Error(
      `Publishing requires exactly ${config.listing.requiredPublishVariations} variations.`
    );
  }

  const labels = new Set();

  for (const variation of listing.variations) {
    if (
      variation.number === undefined ||
      variation.number === null ||
      !String(variation.number).trim()
    ) {
      throw new Error('Every variation requires a number.');
    }

    if (
      variation.label !== undefined &&
      (typeof variation.label !== 'string' || !variation.label.trim())
    ) {
      throw new Error(
        `Invalid label for variation ${variation.number}.`
      );
    }

    const value = variationLabel(variation);

    if (labels.has(value)) {
      throw new Error(`Duplicate variation: ${value}`);
    }

    labels.add(value);

    const price = Number(variation.price);

    if (!Number.isFinite(price) || price <= 0) {
      throw new Error(`Invalid price for variation ${value}.`);
    }

    if (
      !Number.isInteger(variation.quantity) ||
      variation.quantity < 0
    ) {
      throw new Error(`Invalid quantity for variation ${value}.`);
    }

    if (
      typeof variation.imageUrl !== 'string' ||
      !/^https:\/\//i.test(variation.imageUrl)
    ) {
      throw new Error(`Invalid image URL for variation ${value}.`);
    }
  }

  return listing;
}

export function buildListingItem(listing, referenceItem) {
  validateListing(listing);

  if (!referenceItem || typeof referenceItem !== 'object') {
    throw new Error('Reference eBay listing settings are required.');
  }

  const variationValues = listing.variations.map(variationLabel);

  const variations = listing.variations.map(variation => ({
    StartPrice: variation.price,
    Quantity: variation.quantity,
    VariationSpecifics: {
      NameValueList: {
        Name: VARIATION_ASPECT,
        Value: variationLabel(variation)
      }
    }
  }));

  const pictures = listing.variations.map(variation => ({
    VariationSpecificValue: variationLabel(variation),
    PictureURL: variation.imageUrl
  }));

  return {
    Title: listing.title,
    Description: listing.description,

    PrimaryCategory: {
      CategoryID: listing.categoryId
    },

    ItemSpecifics: {
      NameValueList: {
        Name: 'Sport',
        Value: 'Soccer'
      }
    },

    ConditionID: referenceItem.ConditionID,
    ConditionDescriptors: referenceItem.ConditionDescriptors,

    Country: referenceItem.Country,
    Currency: config.listing.currency,
    DispatchTimeMax: referenceItem.DispatchTimeMax,

    ListingDuration: config.listing.duration,
    ListingType: 'FixedPriceItem',

    Location: referenceItem.Location,
    PostalCode: referenceItem.PostalCode,
    Site: referenceItem.Site,

    ShippingDetails: referenceItem.ShippingDetails,
    ReturnPolicy: referenceItem.ReturnPolicy,

    Variations: {
      VariationSpecificsSet: {
        NameValueList: {
          Name: VARIATION_ASPECT,
          Value: variationValues
        }
      },

      Variation: variations,

      Pictures: {
        VariationSpecificName: VARIATION_ASPECT,
        VariationSpecificPictureSet: pictures
      }
    }
  };
}
