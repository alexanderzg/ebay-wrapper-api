import 'dotenv/config';

const required = [
  'EBAY_CLIENT_ID',
  'EBAY_CLIENT_SECRET',
  'EBAY_RUNAME',
  'EBAY_REFRESH_TOKEN'
];

for (const name of required) {
  if (!process.env[name]?.trim()) {
    throw new Error(`Missing environment variable: ${name}`);
  }
}

export const config = Object.freeze({
  port: Number(process.env.PORT || 3000),

  ebay: {
    baseUrl: 'https://api.ebay.com',
    authUrl: 'https://auth.ebay.com/oauth2/authorize',
    tradingUrl: 'https://api.ebay.com/ws/api.dll',

    clientId: process.env.EBAY_CLIENT_ID,
    clientSecret: process.env.EBAY_CLIENT_SECRET,
    ruName: process.env.EBAY_RUNAME,
    refreshToken: process.env.EBAY_REFRESH_TOKEN,

    siteId: '0',
    compatibilityLevel: '1423',

    referenceItemId: '318900423150',

    scopes: [
      'https://api.ebay.com/oauth/api_scope/sell.inventory',
      'https://api.ebay.com/oauth/api_scope/sell.account',
      'https://api.ebay.com/oauth/api_scope/sell.fulfillment'
    ]
  },

  listing: {
    maxVariations: 250,
    publishConfirmation: 'PUBLISH TEST LISTING',
    requiredPublishVariations: 250,
    currency: 'USD',
    duration: 'GTC'
  }
});