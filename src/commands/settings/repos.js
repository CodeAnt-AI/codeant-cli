import { resolveCliTenant } from '../../api/tenant.js';
import { listRepos } from '../../scans/listRepos.js';

export async function runRepos(options = {}) {
  const tenant = await resolveCliTenant(options);
  const result = await listRepos(tenant.organization, tenant);
  if (!result.success) {
    const error = new Error(result.error || 'Failed to list repositories');
    error.exitCode = 1;
    throw error;
  }
  return { org: tenant.organization, repos: result.repos };
}
