import { requestSettings } from './request.js';

export async function runBranchesAll({ repo, ...connection } = {}) {
  return requestSettings('/getAllBranches', { username: repo, bitbucket_access_token: '' }, connection);
}

export async function runBranchesDefault({ repo, ...connection } = {}) {
  return requestSettings('/getDefaultBranch', { username: repo, bitbucket_access_token: '' }, connection);
}

export async function runBranchesUpdateDefault({ repo, branch, ...connection } = {}) {
  return requestSettings('/updateDefaultBranch', { username: repo, branch }, connection);
}
