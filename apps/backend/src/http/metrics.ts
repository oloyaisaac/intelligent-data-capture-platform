/** Low-cardinality process-local HTTP metrics; do not use request URLs, IDs, or tenant labels. */
export interface HttpMetricSample {
  method: string;
  route: string;
  status: number;
  durationMs: number;
}

export interface HttpMetrics {
  observe(sample: HttpMetricSample): void;
  render(): string;
}

import type { OperationalMetricsSnapshot } from '../repositories/metrics-repo';

const JOB_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;

function finiteMetric(value: number | string | null): number {
  if (value === null) return 0;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/** Database aggregates deliberately omit tenant, document, provider, and other unbounded labels. */
export function renderOperationalMetrics(snapshot: OperationalMetricsSnapshot): string {
  const counts = new Map(
    snapshot.jobCounts.map(({ status, count }) => [status, finiteMetric(count)]),
  );
  const lines = [
    '# HELP idcp_jobs Current persisted jobs by state.',
    '# TYPE idcp_jobs gauge',
    ...JOB_STATUSES.map((status) => `idcp_jobs{status="${status}"} ${counts.get(status) ?? 0}`),
    '# HELP idcp_extractions_persisted_total Extraction rows currently retained in the database.',
    '# TYPE idcp_extractions_persisted_total gauge',
    `idcp_extractions_persisted_total ${finiteMetric(snapshot.extractionCount)}`,
    '# HELP idcp_extraction_latency_milliseconds_average Average persisted extraction latency in milliseconds.',
    '# TYPE idcp_extraction_latency_milliseconds_average gauge',
    `idcp_extraction_latency_milliseconds_average ${finiteMetric(snapshot.averageExtractionLatencyMs)}`,
  ];
  return `${lines.join('\\n')}\\n`;
}

function label(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');
}

export function createHttpMetrics(): HttpMetrics {
  const counters = new Map<
    string,
    { method: string; route: string; status: number; count: number; durationMs: number }
  >();
  return {
    observe(sample) {
      const route = sample.route.startsWith('/') ? sample.route : '[unmatched]';
      const method = /^[A-Z]{1,12}$/.test(sample.method) ? sample.method : 'OTHER';
      const status =
        Number.isInteger(sample.status) && sample.status >= 100 && sample.status <= 599
          ? sample.status
          : 500;
      const key = `${method}\u0000${route}\u0000${status}`;
      const entry = counters.get(key) ?? { method, route, status, count: 0, durationMs: 0 };
      entry.count += 1;
      entry.durationMs += Math.max(0, Number.isFinite(sample.durationMs) ? sample.durationMs : 0);
      counters.set(key, entry);
    },
    render() {
      const lines = [
        '# HELP idcp_http_requests_total HTTP requests handled by this process.',
        '# TYPE idcp_http_requests_total counter',
        '# HELP idcp_http_request_duration_milliseconds_sum Sum of request duration in milliseconds.',
        '# TYPE idcp_http_request_duration_milliseconds_sum counter',
      ];
      for (const { method, route, status, count, durationMs } of [...counters.values()].sort(
        (a, b) =>
          `${a.method}${a.route}${a.status}`.localeCompare(`${b.method}${b.route}${b.status}`),
      )) {
        const labels = `method="${label(method)}",route="${label(route)}",status="${status}"`;
        lines.push(`idcp_http_requests_total{${labels}} ${count}`);
        lines.push(`idcp_http_request_duration_milliseconds_sum{${labels}} ${durationMs}`);
      }
      return `${lines.join('\n')}\n`;
    },
  };
}
