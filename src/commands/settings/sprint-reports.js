import { requestSettings } from './request.js';

export async function runSprintReportsList({ repo, status, configId, ...connection } = {}) {
  return requestSettings('/metrics/reports/sprint-reports/list', { repo, status, config_id: configId }, { ...connection, repo });
}

export async function runSprintReportsCreate({ name, repo, scheduleConfig, reportConfig, description, notificationConfig, ...connection } = {}) {
  return requestSettings('/metrics/reports/sprint-reports/create', (tenant) => ({
    name,
    repository: repo,
    provider: tenant.service,
    schedule_config: scheduleConfig ? JSON.parse(scheduleConfig) : undefined,
    report_config: reportConfig ? JSON.parse(reportConfig) : undefined,
    description,
    notification_config: notificationConfig ? JSON.parse(notificationConfig) : undefined,
    created_by: '',
  }), { ...connection, repo });
}

export async function runSprintReportsUpdate({ configId, repo, status, name, description, scheduleConfig, reportConfig, notificationConfig, ...connection } = {}) {
  return requestSettings('/metrics/reports/sprint-reports/update', {
    config_id: configId,
    repo,
    status,
    name,
    description,
    schedule_config: scheduleConfig ? JSON.parse(scheduleConfig) : undefined,
    report_config: reportConfig ? JSON.parse(reportConfig) : undefined,
    notification_config: notificationConfig ? JSON.parse(notificationConfig) : undefined,
  }, { ...connection, repo });
}
