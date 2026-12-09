import { fetchAppApi } from '../../utils/fetchApi.js';
import { resolveCliTenant } from '../../api/tenant.js';

export async function runFeatureFlagsGet({ repo, v2 = false, service, providerBaseUrl, org } = {}) {
  const tenant = await resolveCliTenant({ repo, service, providerBaseUrl, org });
  const path = v2 ? '/config/pull-request/v2/feature-flags' : '/config/pullrequest/feature_flags';
  return fetchAppApi(`${path}/get`, 'POST', v2 ? { repo } : { username: repo }, tenant);
}

export async function runFeatureFlagsUpdate({ repo, flags, v2 = false, service, providerBaseUrl, org } = {}) {
  let feature_flags;
  try {
    feature_flags = JSON.parse(flags);
  } catch {
    const err = new Error('--flags must be valid JSON (e.g. \'{"pr_review":"enable"}\')');
    err.exitCode = 1;
    throw err;
  }
  const tenant = await resolveCliTenant({ repo, service, providerBaseUrl, org });
  const path = v2 ? '/config/pull-request/v2/feature-flags' : '/config/pullrequest/feature_flags';
  return fetchAppApi(`${path}/update`, 'POST', { ...(v2 ? { repo } : { username: repo }), feature_flags }, tenant);
}
