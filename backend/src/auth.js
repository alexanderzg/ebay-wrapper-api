
import crypto from 'node:crypto';
import { config } from './config.js';

const { ebay } = config;

let accessToken = null;
let expiresAt = 0;
let refreshPromise = null;

const pendingStates = new Map();
const STATE_TTL_MS = 10 * 60 * 1000;
const TOKEN_BUFFER_MS = 60 * 1000;

function basicAuthorization() {
  const credentials = `${ebay.clientId}:${ebay.clientSecret}`;
  return `Basic ${Buffer.from(credentials).toString('base64')}`;
}

async function tokenRequest(params) {
  const response = await fetch(
    `${ebay.baseUrl}/identity/v1/oauth2/token`,
    {
      method: 'POST',
      headers: {
        Authorization: basicAuthorization(),
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(15000)
    }
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      `eBay OAuth request failed (${response.status}): ${
        result.error_description || result.error || 'Unknown error'
      }`
    );
  }

  return result;
}

function saveAccessToken(result) {
  if (!result.access_token || !Number.isFinite(Number(result.expires_in))) {
    throw new Error('Invalid OAuth token response from eBay.');
  }

  accessToken = result.access_token;
  expiresAt =
    Date.now() +
    Math.max(0, Number(result.expires_in) * 1000 - TOKEN_BUFFER_MS);
}

export function createAuthorizationUrl() {
  const state = crypto.randomBytes(32).toString('hex');

  const now = Date.now();

  for (const [key, expiry] of pendingStates) {
    if (expiry <= now) pendingStates.delete(key);
  }

  pendingStates.set(state, now + STATE_TTL_MS);

  const params = new URLSearchParams({
    client_id: ebay.clientId,
    redirect_uri: ebay.ruName,
    response_type: 'code',
    scope: ebay.scopes.join(' '),
    state
  });

  return `${ebay.authUrl}?${params}`;
}

export function validateOAuthState(state) {
  if (typeof state !== 'string') return false;

  const expiry = pendingStates.get(state);
  pendingStates.delete(state);

  return expiry !== undefined && expiry > Date.now();
}

export async function exchangeAuthorizationCode(code) {
  if (typeof code !== 'string' || !code.trim()) {
    throw new Error('Missing authorization code.');
  }

  const result = await tokenRequest({
    grant_type: 'authorization_code',
    code: code.trim(),
    redirect_uri: ebay.ruName
  });

  saveAccessToken(result);

  return {
    refreshToken: result.refresh_token,
    expiresIn: result.expires_in
  };
}

export async function getToken() {
  if (accessToken && Date.now() < expiresAt) {
    return accessToken;
  }

  if (!ebay.refreshToken) {
    throw new Error('Missing EBAY_REFRESH_TOKEN in .env.');
  }

  if (!refreshPromise) {
    refreshPromise = (async () => {
      const result = await tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: ebay.refreshToken,
        scope: ebay.scopes.join(' ')
      });

      saveAccessToken(result);
      return accessToken;
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}
