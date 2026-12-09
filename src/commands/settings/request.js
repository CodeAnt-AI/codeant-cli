import { fetchAppApi } from '../../utils/fetchApi.js';
import { resolveCliTenant } from '../../api/tenant.js';

export async function requestSettings(path, body, options = {}) {
  const repo = options.repo || (typeof body === 'object' && (body.repo || body.username));
  const tenant = await resolveCliTenant({ ...options, repo });
  const payload = typeof body === 'function' ? body(tenant) : body;
  return fetchAppApi(path, 'POST', { ...tenant.requestBody, ...payload }, tenant);
}
