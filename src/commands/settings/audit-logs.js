import { requestSettings } from './request.js';

export async function runAuditLogsSettings({ days, page, limit, ...connection } = {}) {
  return requestSettings('/account/audit/events', {
    days: days !== undefined ? Number(days) : 30,
    page: page !== undefined ? Number(page) : 1,
    limit: limit !== undefined ? Number(limit) : 50,
  }, connection);
}
