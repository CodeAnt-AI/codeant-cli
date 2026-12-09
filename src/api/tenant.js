import { validateConnection } from '../scans/connectionHandler.js';
import { getConfigValue, setConfigValue } from '../utils/config.js';
import { getBaseUrl } from '../utils/baseUrl.js';

const SERVICE_ALIASES = { azure_devops: 'azuredevops', ado: 'azuredevops' };
const PROVIDER_BASE_FIELDS = {
  github: 'github_base_url',
  gitlab: 'gitlab_base_url',
  bitbucket: 'bitbucket_base_url',
  azuredevops: 'azure_devops_base_url',
};

export function normalizeService(value) {
  const service = String(value || '').trim().toLowerCase();
  return SERVICE_ALIASES[service] || service;
}

export async function resolveCliTenant({ org, service, providerBaseUrl, repo } = {}) {
  const validation = await validateConnection();
  if (!validation.success) {
    throw new Error(validation.error || 'Unable to load authenticated CodeAnt organizations.');
  }
  const requestedService = normalizeService(service);
  const candidates = (validation.connections || []).filter((connection) => {
    const orgMatches = !org || String(connection.organizationName || '').toLowerCase() === String(org).toLowerCase()
      || String(connection.organizationName || '').toLowerCase().startsWith(`${String(org).toLowerCase()}/`);
    const serviceMatches = !requestedService || normalizeService(connection.service) === requestedService;
    const connectionOrg = String(connection.organizationName || '').toLowerCase();
    const requestedRepo = String(repo || '').toLowerCase();
    const repoMatches = !repo || (connectionOrg && (requestedRepo === connectionOrg || requestedRepo.startsWith(`${connectionOrg}/`)));
    const urlMatches = !providerBaseUrl || !connection.baseUrl || String(connection.baseUrl).replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase()
      === String(providerBaseUrl).replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase();
    return orgMatches && serviceMatches && repoMatches && urlMatches;
  });
  if (candidates.length === 0) {
    throw new Error('No authenticated organization matches the requested repository/connection. Run `codeant scans orgs` to list available connections.');
  }
  const saved = process.env.CODEANT_API_TOKEN ? null : getConfigValue('apiConnection');
  const connection = candidates.find((candidate) => saved?.apiUrl === getBaseUrl()
    && candidate.organizationName === saved.organizationName
    && candidate.service === saved.service
    && candidate.baseUrl === saved.baseUrl)
    || candidates.find((candidate) => saved?.apiUrl === getBaseUrl() && candidate.organizationName === saved.organizationName)
    || candidates[0];
  const normalizedService = normalizeService(connection.service);
  const baseField = PROVIDER_BASE_FIELDS[normalizedService];
  if (!baseField) throw new Error(`Application APIs are not supported for service ${connection.service}.`);
  const organization = connection.organizationName;
  const baseUrl = providerBaseUrl || connection.baseUrl;
  if (!baseUrl) {
    throw new Error('The provider base URL is unavailable. Pass --provider-base-url explicitly.');
  }
  // Never replace the user's saved default when an agent/CI supplies its own key.
  if (!process.env.CODEANT_API_TOKEN) {
    try { setConfigValue('apiConnection', { ...connection, apiUrl: getBaseUrl() }); } catch { /* Read-only environments can still make requests. */ }
  }
  return {
    organization,
    service: normalizedService,
    providerBaseUrl: baseUrl,
    requestBody: {
      org: organization.split('/')[0],
      organization,
      service: normalizedService,
      [baseField]: baseUrl,
    },
  };
}
