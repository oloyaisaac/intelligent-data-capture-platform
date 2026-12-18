import type { Database } from '../db/database';

export interface OperationalMetricsSnapshot {
  jobCounts: readonly { status: string; count: number | string }[];
  extractionCount: number | string;
  averageExtractionLatencyMs: number | string | null;
}

/** Persistence-only aggregate queries used by the operational metrics endpoint. */
export class MetricsRepository {
  constructor(private readonly db: Database) {}

  async snapshot(): Promise<OperationalMetricsSnapshot> {
    const [jobCounts, extractionTotals] = await Promise.all([
      this.db.query<{ status: string; count: number | string }>(
        'SELECT status, COUNT(*) AS count FROM jobs GROUP BY status',
      ),
      this.db.query<{
        count: number | string;
        average_latency_ms: number | string | null;
      }>('SELECT COUNT(*) AS count, AVG(latency_ms) AS average_latency_ms FROM extractions'),
    ]);
    return {
      jobCounts,
      extractionCount: extractionTotals[0]?.count ?? 0,
      averageExtractionLatencyMs: extractionTotals[0]?.average_latency_ms ?? 0,
    };
  }
}
