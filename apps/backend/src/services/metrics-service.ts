import type { OperationalMetricsSnapshot } from '../repositories/metrics-repo';
import type { MetricsRepository } from '../repositories/metrics-repo';

/** Application boundary for the operational metrics snapshot. */
export class MetricsService {
  constructor(private readonly repository: MetricsRepository) {}

  snapshot(): Promise<OperationalMetricsSnapshot> {
    return this.repository.snapshot();
  }
}
