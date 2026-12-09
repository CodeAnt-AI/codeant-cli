import { runApiRequest } from './request.js';

function collect(value, previous) {
  return [...previous, value];
}

export default function registerApiCommands(program, { runCmd }) {
  const api = program
    .command('api')
    .description('Call any authenticated CodeAnt application API');

  api
    .command('request <method> <path>')
    .description('Send an authenticated request to a relative CodeAnt API path')
    .option('--query <json>', 'Query parameters as a JSON object')
    .option('--body <json>', 'JSON request body')
    .option('--body-file <path>', 'Read the JSON request body from a file')
    .option('--output <path>', 'Save the response bytes to a file (PDF, ZIP, CSV, JSON, etc.)')
    .option('--auth <mode>', 'cli (automatic connection) or token (endpoint-specific bearer authentication)', 'cli')
    .option('--org <organization>', 'Authenticated CodeAnt organization')
    .option('--service <provider>', 'SCM provider: github, gitlab, bitbucket, or azuredevops')
    .option('--provider-base-url <url>', 'Provider base URL override for self-hosted SCMs')
    .option('-H, --header <header>', 'Additional header (repeatable, "Name: value")', collect, [])
    .action((method, path, options) => runCmd(() => runApiRequest({
      method,
      path,
      query: options.query,
      body: options.body,
      bodyFile: options.bodyFile,
      headers: options.header,
      org: options.org,
      service: options.service,
      providerBaseUrl: options.providerBaseUrl,
      output: options.output,
      auth: options.auth,
    })));

}
