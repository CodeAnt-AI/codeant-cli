import { requestSettings } from './request.js';

export async function runTeamSubscriptionsList(connection = {}) {
  return requestSettings('/account/subscriptions/list', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service, }), connection);
}

export async function runTeamUsersList({ subscriptionId, ...connection } = {}) {
  return requestSettings('/account/subscription/users/list', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service, subscription_id: subscriptionId }), connection);
}

export async function runTeamUserGet({ userId, ...connection } = {}) {
  return requestSettings('/account/users/user/get', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service, user_id: userId }), connection);
}

export async function runTeamUserCreate({ userId, email, name, role, planIds, subscriptionIds, invited, ...connection } = {}) {
  return requestSettings('/account/users/user/create', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service,
    users: [{
      organization_id: tenant.organization.split('/')[0],
      platform: tenant.service,
      user_id: userId,
      email,
      name,
      role,
      plan_ids: planIds ? JSON.parse(planIds) : [],
      subscription_ids: subscriptionIds ? JSON.parse(subscriptionIds) : [],
    }],
    invited: invited ?? false,
  }), connection);
}

export async function runTeamUserDelete({ userId, ...connection } = {}) {
  return requestSettings('/account/users/user/delete', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service, user_id: userId }), connection);
}

export async function runTeamUserUpdate({ userId, email, name, role, status, planIds, subscriptionIds, ...connection } = {}) {
  return requestSettings('/account/users/user/update', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service,
    user_id: userId,
    email,
    name,
    role,
    status,
    plan_ids: planIds ? JSON.parse(planIds) : [],
    subscription_ids: subscriptionIds ? JSON.parse(subscriptionIds) : [],
  }), connection);
}

export async function runTeamRbacGet({ repo, ...connection } = {}) {
  return requestSettings('/account/rbac/settings/get', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service, repo }), { ...connection, repo });
}

export async function runTeamRbacSave({ repo, data, ...connection } = {}) {
  return requestSettings('/account/rbac/settings/save', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service, repo, data: JSON.parse(data) }), { ...connection, repo });
}

export async function runTeamPlanEnd({ includeUsers, ...connection } = {}) {
  return requestSettings('/account/plan/subscriptions/end', (tenant) => ({ organization_id: tenant.organization.split('/')[0], platform: tenant.service, include_users: includeUsers ?? false }), connection);
}
