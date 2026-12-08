import { access } from 'node:fs/promises';

export async function chromiumExecutable() {
  const candidates = [
    process.env.BROWSER_EXECUTABLE,
    '/usr/bin/chromium', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ];
  for (const path of candidates.filter(Boolean)) {
    try { await access(path); return path; } catch {}
  }
  throw new Error('Install Chromium or set BROWSER_EXECUTABLE to its executable path.');
}

// The harness stores fixtures by resource path. Map the real browser's
// GraphQL query to that resource and wrap the response for its field.
export function fixtureRequest(request) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/graphql') return request;
  const { variables } = JSON.parse(request.postData);
  if (typeof variables?.path === 'string') {
    return { ...request, method: 'GET', url: new URL('/api' + variables.path, url).href, graphField: 'read' };
  }
  if (variables?.input) {
    return { ...request, method: 'GET', url: new URL('/api/public/vendors/nearby', url).href, graphField: 'nearby' };
  }
  throw new Error('Unsupported GraphQL browser fixture');
}

export function fixtureResponse(request, value) {
  if (!request.graphField) return value;
  if (value?.error) return { data: null, errors: [{ message: value.error.message, extensions: { code: value.error.code } }] };
  return { data: { [request.graphField]: value } };
}
