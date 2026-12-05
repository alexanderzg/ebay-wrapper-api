
import { XMLParser } from 'fast-xml-parser';
import { create } from 'xmlbuilder2';
import crypto from 'node:crypto';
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

  const xml = await response.text();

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

  if (!/^[a-zA-Z0-9._-]+\.jpe?g$/i.test(filename)) {
    throw new Error('Invalid JPEG filename.');
  }

  const xml = buildXml('UploadSiteHostedPictures', {
    PictureName: filename,
    PictureSet: 'Standard'
  });

  const boundary = `----ebay-${crypto.randomUUID()}`;

  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\n` +
      'Content-Disposition: form-data; name="XML Payload"\r\n' +
      'Content-Type: text/xml\r\n\r\n' +
      xml +
      `\r\n--${boundary}\r\n` +
      `Content-Disposition: form-data; name="image"; filename="${filename}"\r\n` +
      'Content-Type: image/jpeg\r\n\r\n'
    ),
    image,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ]);

  return tradingCall('UploadSiteHostedPictures', null, {
    multipart: true,
    body,
    contentType: `multipart/form-data; boundary=${boundary}`
  });
}
