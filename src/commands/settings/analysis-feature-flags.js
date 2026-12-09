import { fetchAppApi } from '../../utils/fetchApi.js';
import { resolveCliTenant } from '../../api/tenant.js';

export async function runAnalysisFeatureFlagsGet({ repo, service, providerBaseUrl, org } = {}) {
  const tenant = await resolveCliTenant({ repo, service, providerBaseUrl, org });
  return fetchAppApi('/analysis/config/feature-flags/get', 'POST', { repo }, tenant);
}

export async function runAnalysisFeatureFlagsUpdate({ repo, flags, service, providerBaseUrl, org } = {}) {
  let feature_flags;
  try {
    feature_flags = JSON.parse(flags);
  } catch {
    const err = new Error('--flags must be valid JSON (e.g. \'{"sast_analysis":"enabled"}\')');
    err.exitCode = 1;
    throw err;
  }
  const tenant = await resolveCliTenant({ repo, service, providerBaseUrl, org });
  return fetchAppApi('/analysis/config/feature-flags/update', 'POST', { repo, feature_flags }, tenant);
}
