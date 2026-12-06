
import { XMLParser } from 'fast-xml-parser';
import { create } from 'xmlbuilder2';
import { config } from './config.js';
import { getToken } from './auth.js';

const NAMESPACE = 'urn:ebay:apis:eBLBaseComponents';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false
});

export class EbayApiError extends Error {
  constructor(message, { status, callName, details } = {}) {
    super(message);
    this.name = 'EbayApiError';
    this.status = status;
    this.callName = callName;
    this.details = details;
  }
}

export function buildXml(callName, payload = {}) {
  return create({
    [`${callName}Request`]: {
      '@xmlns': NAMESPACE,
      ...payload
    }
  }).end();
}

function parseResponse(xml, callName, status) {
  let parsed;

  try {
    parsed = parser.parse(xml);
  } catch {
    throw new EbayApiError('Invalid XML response from eBay.', {
      status,
      callName
    });
  }

  const result = parsed?.[`${callName}Response`];

  if (!result || typeof result !== 'object') {
    throw new EbayApiError(
      `Unexpected response from eBay for ${callName}.`,
      { status, callName }
    );
  }

  if (!['Success', 'Warning'].includes(result.Ack)) {
    throw new EbayApiError(
      `eBay ${callName} failed: ${JSON.stringify(result.Errors || result.Ack).slice(0, 800)}`,
      {
        status: 502,
        callName,
        details: result.Errors ?? result
      }
    );
  }

  return result;
}

export async function tradingCall(callName, payload, options = {}) {
  const token = await getToken();

  const isMultipart = options.multipart === true;
  const body = isMultipart
    ? options.body
    : typeof payload === 'string'
      ? payload
      : buildXml(callName, payload);

  const response = await fetch(config.ebay.tradingUrl, {
    method: 'POST',
    headers: {
      'X-EBAY-API-CALL-NAME': callName,
      'X-EBAY-API-SITEID': config.ebay.siteId,
      'X-EBAY-API-COMPATIBILITY-LEVEL':
        config.ebay.compatibilityLevel,
      'X-EBAY-API-IAF-TOKEN': token,
      'Content-Type': isMultipart
        ? options.contentType
        : 'text/xml'
    },
    body,
    signal: AbortSignal.timeout(30000)
  });

const buffer = await response.arrayBuffer();
const raw = Buffer.from(buffer);

const xml = raw.toString('latin1').split(
    /(<VariationSpecificValue>[\s\S]*?<\/VariationSpecificValue>)/g
).map(part => {
    const bytes = Buffer.from(part, 'latin1');

    if (part.startsWith('<VariationSpecificValue>')) {
        try {
            return new TextDecoder('utf-8', {
                fatal: true
            }).decode(bytes);
        } catch {
            return new TextDecoder('windows-1252').decode(bytes);
        }
    }

    return bytes.toString('utf8');
}).join('');

// console.log('eBay response encoding:', encoding);
  if (!response.ok) {
    throw new EbayApiError(
      `eBay ${callName} returned HTTP ${response.status}.`,
      {
        status: response.status,
        callName,
        details: xml.slice(0, 2000)
      }
    );
  }

  return parseResponse(xml, callName, response.status);
}

export async function getItem(itemId) {
  if (!/^\d+$/.test(String(itemId))) {
    throw new Error('Invalid eBay item ID.');
  }

  return tradingCall('GetItem', {
    ItemID: String(itemId),
    DetailLevel: 'ReturnAll'
  });
}

export async function verifyFixedPriceItem(item) {
  return tradingCall('VerifyAddFixedPriceItem', {
    Item: item
  });
}

export async function addFixedPriceItem(item) {
  return tradingCall('AddFixedPriceItem', {
    Item: item
  });
}

export async function uploadSiteHostedPicture(filename, image) {
    if (!Buffer.isBuffer(image) || image.length === 0) {
        throw new Error('Image must be a non-empty Buffer.');
    }

    const extension = filename.split('.').pop().toLowerCase();

    const types = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp'
    };

    const contentType = types[extension];

    if (!contentType)
        throw new Error('Unsupported image format');

    const token = await getToken();

    const form = new FormData();

    form.append(
        'image',
        new Blob([image], { type: contentType }),
        filename
    );

    const response = await fetch(
        'https://apim.ebay.com/commerce/media/v1_beta/image/create_image_from_file',
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`
            },
            body: form,
            signal: AbortSignal.timeout(30000)
        }
    );

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            `eBay image upload failed: ${JSON.stringify(result)}`
        );
    }

    return result;
}
