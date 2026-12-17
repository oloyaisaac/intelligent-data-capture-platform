import { createHttpMetrics } from '../src/http/metrics';
import { createHarness, registerAccount, type Harness, type TestAccount } from './helpers';

describe('HTTP metrics', () => {
  it('renders request counters and duration sums using bounded route templates', () => {
    const metrics = createHttpMetrics();
    metrics.observe({ method: 'GET', route: '/documents/:id', status: 200, durationMs: 12 });
    metrics.observe({ method: 'GET', route: '/documents/:id', status: 200, durationMs: 8 });
    const rendered = metrics.render();
    expect(rendered).toContain(
      'idcp_http_requests_total{method="GET",route="/documents/:id",status="200"} 2',
    );
    expect(rendered).toContain(
      'idcp_http_request_duration_milliseconds_sum{method="GET",route="/documents/:id",status="200"} 20',
    );
    expect(rendered).not.toContain('document-id');
  });

  it('normalizes unmatched routes and invalid methods without leaking query strings', () => {
    const metrics = createHttpMetrics();
    metrics.observe({
      method: 'get /?token=secret',
      route: '[unmatched]',
      status: 0,
      durationMs: -2,
    });
    const rendered = metrics.render();
    expect(rendered).toContain('method="OTHER",route="[unmatched]",status="500"} 1');
    expect(rendered).not.toContain('secret');
  });
});

describe('protected Prometheus endpoint', () => {
  let harness: Harness;
  let owner: TestAccount;

  beforeAll(async () => {
    harness = await createHarness();
    owner = await registerAccount(harness);
  });

  afterAll(async () => harness.close());

  it('requires an administrator session and emits metrics after a request', async () => {
    const denied = await harness.api.get('/api/v1/metrics');
    expect(denied.statusCode).toBe(401);

    const response = await harness.api.get('/api/v1/metrics', owner.accessToken);
    expect(response.statusCode).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body).toContain('idcp_http_requests_total');
    expect(response.body).not.toContain(owner.email);
  });
});
