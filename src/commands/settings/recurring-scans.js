import { requestSettings } from './request.js';

export async function runRecurringScanslist({ repo, status, scheduleId, ...connection } = {}) {
  return requestSettings('/analysis/utils/recurring-scans/list', { repo, status, schedule_id: scheduleId }, { ...connection, repo });
}

export async function runRecurringScansCreate({ name, repo, scheduleConfig, scanConfig, description, notificationConfig, ...connection } = {}) {
  return requestSettings('/analysis/utils/recurring-scans/create', (tenant) => ({
    name,
    repository: repo,
    provider: tenant.service,
    schedule_config: scheduleConfig ? JSON.parse(scheduleConfig) : undefined,
    scan_config: scanConfig ? JSON.parse(scanConfig) : undefined,
    description,
    notification_config: notificationConfig ? JSON.parse(notificationConfig) : undefined,
    created_by: '',
  }), { ...connection, repo });
}

export async function runRecurringScansUpdate({ scheduleId, repo, status, name, description, scheduleConfig, scanConfig, notificationConfig, ...connection } = {}) {
  return requestSettings('/analysis/utils/recurring-scans/update', {
    schedule_id: scheduleId,
    repo,
    status,
    name,
    description,
    schedule_config: scheduleConfig ? JSON.parse(scheduleConfig) : undefined,
    scan_config: scanConfig ? JSON.parse(scanConfig) : undefined,
    notification_config: notificationConfig ? JSON.parse(notificationConfig) : undefined,
  }, { ...connection, repo });
}
