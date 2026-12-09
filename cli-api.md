# CodeAnt application APIs from the CLI

The CLI can call the authenticated application endpoints used by the CodeAnt web app without adding a second backend adapter for each endpoint. Sign in once, select one exact organization/provider connection, then use a first-class command or the generic API request command.

```bash
codeant login
codeant scans orgs
```

`CODEANT_API_TOKEN` and `CODEANT_API_URL` can be used instead of the saved login for agents, CI, and self-hosted installations. Explicit API URLs are used as provided; legacy hosts are no longer rewritten.

The browser login binds the CLI key to the signed-in user and the exact connections visible to that user. For application API calls, the backend resolves the selected connection and injects the same verified user identity used by the app. The existing organization-membership, RBAC, repository-access, audit, and request guards still run. CLI keys expire after 90 days by default (`CLI_API_KEY_TTL_DAYS` controls the backend deployment value), and `codeant logout` revokes the key server-side before deleting it locally.

Keys created before this authenticated application-API bridge do not contain the verified user identity. Run `codeant logout` followed by `codeant login` once after upgrading.

## Shared settings routes

Feature flags, PR instructions, branches, recurring scans, sprint/CVE reports, audit events, and team management call the existing dashboard routes. The CLI silently fills in organization, provider, and provider base URL. Explicit flags take precedence; otherwise it uses the repository-matching connection, the saved connection for the current API server when it matches, or the first authenticated connection. Successful connection selection is remembered locally unless `CODEANT_API_TOKEN` is set. Override any selection with `--org`, `--service`, or `--provider-base-url`.

```bash
codeant settings feature-flags-get --repo Acme/api --v2
codeant settings analysis-feature-flags-get --repo Acme/api
codeant settings feature-flags-get --repo Acme/api --service gitlab --provider-base-url https://gitlab.acme.test
```

The corresponding update commands accept the same connection options. Their existing `--flags` replacement behavior is unchanged. Deploy the shared-route backend authentication changes before releasing this CLI update.

Settings commands return the shared API response directly; for example, `branches-update-default` returns `branches`. Schedule creators come from the authenticated identity, so `--created-by` is no longer accepted.

## Hotlist findings

Hotlist commands use the same organization-wide snapshot, ranking, filters, stable finding IDs, and cursor pagination as the app.

```bash
# First page; org/service are auto-selected when unambiguous
codeant hotlist list

# Highest-priority production findings for one authenticated connection
codeant hotlist list \
  --org CodeAnt-AI \
  --service github \
  --severity critical,high \
  --validation exploit_confirmed \
  --limit 50

# Fetch every SCA finding across the organization
codeant hotlist list --org CodeAnt-AI --service github --type SCA --all

# Continue a page using next_cursor from the previous response
codeant hotlist list --org CodeAnt-AI --service github --cursor '<cursor>'

# Fetch exactly one finding using the stable ID shown in the app
codeant hotlist get 0123456789abcdef0123456789abcdef \
  --org CodeAnt-AI \
  --service github
```

Supported `hotlist list` filters:

| Option | Values |
|---|---|
| `--search` | title, repository/account, path, package, CVE, or check ID |
| `--type` | `AI Exploitation`, `SCA`, `SAST`, `Secrets`, `IaC`, `Infrastructure` |
| `--location` | repository full names or cloud accounts |
| `--severity` | `critical`, `high`, `medium`, `low`, `unknown` |
| `--ticket-status` | `created`, `not_created` |
| `--compliance` | framework keys such as `soc2` |
| `--validation` | `exploit_confirmed` |

Comma-separated values are accepted. The default page size is 30 and the maximum is 100. `--all` follows every cursor. If the first organization snapshot is still being built, the command waits up to 60 seconds; change that with `--max-wait <seconds>`.

For self-hosted GitHub, GitLab, Bitbucket, or Azure DevOps, the CLI normally discovers the provider base URL from the authenticated connection. Use `--provider-base-url` only to override it.

## All findings

Use `codeant findings` for first-class access to repository findings, organization Hotlist and anti-pattern findings, AWS/Azure/GCP cloud-security findings, and pentest engagements. The full command matrix, provider-specific fields, examples, and agent workflow are documented in the [CodeAnt findings documentation](https://docs.codeant.ai/cli/findings).

## Any app API

There is no per-route CLI allowlist. Call the same method/path used by the app:

```bash
codeant api request POST /account/subscriptions/list --body '{}'
codeant api request POST /account/audit/events/export --body '{}' --output audit.json
```

Webhooks, OAuth callbacks, internal workers, and APIs using SCM/CodeAnt integration tokens retain their endpoint-specific authentication. To call those endpoints with the required bearer credential, set `CODEANT_API_TOKEN` and use `api request ... --auth token`; this skips CLI connection discovery, without bypassing any server checks.

Use `--query` for GET/HEAD requests. `--output` writes the exact successful response bytes, including PDF, ZIP, CSV, and other exports. API errors retain their status/message and do not overwrite the output file. Request payloads must follow the existing endpoint schema. For shared app handlers that require a provider token, an empty `access_token` (or non-GitHub `bitbucket_access_token`) requests the selected integration's stored credential after organization membership is checked.

Use the generic request command when a first-class command does not exist yet:

```bash
codeant api request GET /some/read/endpoint \
  --org CodeAnt-AI --service github \
  --query '{"page":1}'

codeant api request POST /some/app/endpoint \
  --org CodeAnt-AI --service github \
  --body '{"repo":"CodeAnt-AI/example"}'

codeant api request PATCH /some/app/endpoint \
  --org CodeAnt-AI --service github \
  --body-file ./request.json \
  --header 'If-Match: revision-123'
```

The output is JSON:

```json
{
  "ok": true,
  "status": 200,
  "tenant": {
    "org": "CodeAnt-AI",
    "service": "github"
  },
  "data": {}
}
```

Security properties:

- The path must start with `/` and is always resolved against the configured CodeAnt API host. Absolute and protocol-relative URLs are rejected, so the bearer token cannot be forwarded to another host.
- Authentication is supplied from `CODEANT_API_TOKEN` or the key saved by `codeant login`.
- `--org`, `--service`, and the discovered provider base URL must match one saved login connection exactly. They are selected automatically from the authenticated connections and the saved default. Use `--provider-base-url` for a self-hosted override.
- POST/PUT/PATCH/DELETE bodies must be JSON objects. The CLI adds the selected tenant fields before sending the request; conflicting tenant values are rejected by the backend.
- `Authorization`, `Cookie`, `Host`, `Content-Length`, and the `X-CodeAnt-CLI-*` tenant headers cannot be overridden.
- The backend remains authoritative for account access, organization membership, RBAC, and endpoint authorization.

The generic command can call write endpoints. Review the method, path, and body before running it.

## Agent and MCP access

Run `codeant mcp` or install the CodeAnt MCP bundle. Agents receive dedicated read-only tools:

- `codeant_hotlist_list` — filter and page through organization-wide findings.
- `codeant_hotlist_get` — fetch one finding by stable ID.
- `codeant_api_get` — authenticated GET access for newly-added read APIs.
- `codeant_findings_antipatterns` — selected or all-repository anti-pattern findings.
- `codeant_cloud_scan_history`, `codeant_cloud_findings_list`, `codeant_cloud_finding_get` — cloud scan discovery, findings, and detail.
- `codeant_pentest_history`, `codeant_pentest_issues`, `codeant_pentest_report` — pentest engagement discovery and results.

Set `CODEANT_READ_ONLY=0` to opt in to write tools, including `codeant_api_request` for POST/PUT/PATCH/DELETE. Read-only mode is the default. The MCP server never opens a browser during startup; the agent must explicitly call `codeant_login` when no token is configured.

## Troubleshooting

| Error | Resolution |
|---|---|
| No matching organization | Run `codeant scans orgs`, then pass its exact `organizationName` and `service`. |
| Use another connection | Override with `--org`, `--service`, and/or `--provider-base-url`; the choice is remembered for subsequent requests. |
| Access denied (403) | Check the selected connection and the permission named by the backend. Re-login only when the response indicates invalid authentication. |
| Invalid token after upgrading | Older keys lack verified CLI identity metadata. Run `codeant logout`, then `codeant login`. |
| Hotlist is still building | Retry, or increase `--max-wait`. |
| Finding not found | Refresh the app/Hotlist and copy the current stable finding ID and tenant context. |

## History scan API workflow

The CLI uses `POST /extension/analysis/run` with `repo`, `branch`, `commit_id`, and optional `scan_types: ["historical_secrets"]`. The response includes `scan_run_id`. Omitting `scan_types` preserves the existing scanner selection.

Poll `POST /extension/scans2/secrets/history/status` with `repo` and `scan_run_id`. Retrieve `POST /extension/scans2/secrets/history/results` with the same fields and optional comparison `commit_id`, `filter_dismissed`, and `include_false_positives`. Both extension endpoints authenticate the connection key and enforce organization/provider/repository scope. Results return `findings`, `run`, and `status`; they never return credential storage.

The authenticated application aliases are `/analysis/secrets/repository/status` and `/analysis/secrets/repository/fetch`. Existing `/api/analysis/start` also accepts `scan_types: ["historical_secrets"]` with its existing authentication contract. `/api/analysis/results/secrets` and `/api/analysis/results/sca` expose the same safe validation and dependency evidence as extension readers.

See [the history workflow and SCA contract](scans.md#git-history-secrets-beta) for commands, state meanings, comparison semantics, and migration details. Deploy backend support first. Older artifacts remain readable; no automatic rescans or backfills are triggered.

Legacy extension operation route files carry a retirement TODO for **2027-01-22** (45 days after this migration). Removal requires updated CLI/IDE clients and equivalent shared flows; login/logout/status and dashboard/version endpoints are explicitly retained, and operations without equivalent shared flows remain available until migrated.
