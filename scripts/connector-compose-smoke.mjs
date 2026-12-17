// Synthetic runtime check against the disposable Compose stack in CI.
const base = 'http://127.0.0.1:4000/api/v1';
async function request(path, body, token) {
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const responseText = await response.text();
  let value;
  try {
    value = responseText ? JSON.parse(responseText) : {};
  } catch {
    value = { raw: responseText.slice(0, 500) };
  }
  if (!response.ok) {
    // The response is synthetic CI data; surface bounded server details to make smoke failures
    // actionable without ever printing credentials or request bodies.
    throw new Error(
      `Unexpected ${response.status} from ${path}: ${JSON.stringify(value).slice(0, 800)}`,
    );
  }
  return value;
}
const account = await request('/auth/register', {
  email: 'connector-smoke@example.com',
  password: 'synthetic password for compose testing only',
  displayName: 'Compose test',
  organisationName: 'Compose test',
  acceptTerms: true,
});
const connector = await request(
  '/connectors',
  {
    type: 'csv',
    name: 'Compose CSV',
    config: {
      directory: process.argv[2] ?? '/connector-output',
      filename: 'out.csv',
    },
  },
  account.accessToken,
);
const health = await request(`/connectors/${connector.id}/test`, {}, account.accessToken);
if (health.ok !== true) throw new Error('Packaged connector health check failed');

// The CSV child must not be able to create directories inside the API-owned document volume.
// This assertion fails if Docker starts children with the API uid or mounts /data writable to them.
const restricted = await request(
  '/connectors',
  {
    type: 'csv',
    name: 'Compose isolation probe',
    config: { directory: '/data/documents/connector-isolation-probe', filename: 'probe.csv' },
  },
  account.accessToken,
);
const denied = await request(`/connectors/${restricted.id}/test`, {}, account.accessToken);
if (denied.ok !== false) {
  throw new Error('Connector child unexpectedly accessed the API-owned /data volume');
}
console.log('Packaged connector runs under its dedicated UID and cannot access /data.');
