import { readFile } from 'node:fs/promises';

import { fetchApiResponse } from '../../utils/fetchApi.js';
import { resolveCliTenant } from '../../api/tenant.js';

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const BLOCKED_HEADERS = new Set([
  'authorization',
  'cookie',
  'host',
  'content-length',
  'x-codeant-cli-org',
  'x-codeant-cli-service',
  'x-codeant-cli-base-url',
]);

export function normalizeApiPath(path) {
  const value = String(path || '').trim();
  if (!value.startsWith('/') || value.startsWith('//')) {
    throw new Error('API path must be relative to the configured CodeAnt API URL and start with `/`.');
  }
  const resolved = new URL(value, 'https://codeant.invalid');
  if (resolved.origin !== 'https://codeant.invalid') {
    throw new Error('API path must stay on the configured CodeAnt API host.');
  }
  return `${resolved.pathname}${resolved.search}`;
}

export function parseJsonObject(value, label) {
  const parsed = parseJsonValue(value, label);
  if (parsed === undefined) return undefined;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`${label} must be a JSON object.`);
  }
  return parsed;
}

export function parseJsonValue(value, label) {
  if (value === undefined || value === null || value === '') return undefined;
  let parsed;
  try {
    parsed = typeof value === 'string' ? JSON.parse(value) : value;
  } catch (error) {
    throw new Error(`Invalid ${label} JSON: ${error.message}`);
  }
  return parsed;
}

export function parseHeaders(values = []) {
  const headers = {};
  for (const entry of values || []) {
    const separator = String(entry).indexOf(':');
    if (separator < 1) throw new Error(`Invalid header ${JSON.stringify(entry)}; expected "Name: value".`);
    const name = String(entry).slice(0, separator).trim();
    const value = String(entry).slice(separator + 1).trim();
    if (BLOCKED_HEADERS.has(name.toLowerCase())) {
      throw new Error(`Header ${name} is managed by CodeAnt CLI and cannot be overridden.`);
    }
    headers[name] = value;
  }
  return headers;
}

export async function runApiRequest({
  path,
  method,
  query,
  body,
  bodyFile,
  headers,
  org,
  service,
  providerBaseUrl,
  output,
  auth = 'cli',
} = {}) {
  const normalizedMethod = String(method || 'GET').toUpperCase();
  if (!['cli', 'token'].includes(auth)) throw new Error('--auth must be cli or token.');
  if (auth === 'token' && !process.env.CODEANT_API_TOKEN?.trim()) {
    throw new Error('--auth token requires CODEANT_API_TOKEN.');
  }
  if (!METHODS.has(normalizedMethod)) {
    throw new Error(`Unsupported method ${normalizedMethod}. Use ${[...METHODS].join(', ')}.`);
  }
  if (body !== undefined && bodyFile) {
    throw new Error('Use either --body or --body-file, not both.');
  }

  let requestBody = parseJsonValue(body, 'body');
  if (bodyFile) {
    requestBody = parseJsonValue(await readFile(bodyFile, 'utf8'), 'body file');
  }

  const normalizedPath = normalizeApiPath(path);
  const requestHeaders = parseHeaders(headers);
  const requestQuery = parseJsonObject(query, 'query');
  if (['GET', 'HEAD'].includes(normalizedMethod) && requestBody !== undefined) {
    throw new Error('Use --query for GET/HEAD requests; these methods cannot send a body.');
  }
  const tenant = auth === 'token' ? null : await resolveCliTenant({
    org: org || requestBody?.org || requestBody?.organization_id || requestQuery?.org,
    service: service || requestBody?.service || requestQuery?.service,
    providerBaseUrl,
    repo: requestBody?.repo || requestBody?.repository || requestQuery?.repo,
  });
  if (tenant && !['GET', 'HEAD'].includes(normalizedMethod)) {
    if (requestBody !== undefined && (!requestBody || typeof requestBody !== 'object' || Array.isArray(requestBody))) {
      throw new Error('Authenticated application API request bodies must be JSON objects.');
    }
    requestBody = { ...tenant.requestBody, ...(requestBody || {}) };
  }
  const response = await fetchApiResponse(normalizedPath, {
    method: normalizedMethod,
    query: requestQuery,
    body: requestBody,
    headers: requestHeaders,
    allowHttpError: true,
    tenant,
    ...(output ? { outputFile: output } : {}),
  });
  return {
    ok: response.ok,
    status: response.status,
    tenant: tenant?.requestBody || null,
    data: response.data,
  };
}
