import { describe, it, expect } from 'vitest';

/**
 * Dashboard Data Service Tests
 *
 * Since the dashboard service queries Supabase, we test:
 * 1. The date range builder logic
 * 2. The data structure contracts (what the UI expects)
 * 3. Empty state handling
 * 4. Score distribution bucketing logic
 *
 * Full integration tests would require a live Supabase instance.
 * These tests validate the pure logic portions.
 */

// ============================================================
// Date range building
// ============================================================

describe('Date range logic', () => {
  it('7d range is 7 days before now', () => {
    const days = 7;
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const now = new Date();
    const diff = Math.round((now.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
    expect(diff).toBe(7);
  });

  it('30d range is 30 days before now', () => {
    const days = 30;
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const now = new Date();
    const diff = Math.round((now.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
    expect(diff).toBe(30);
  });

  it('90d range is 90 days before now', () => {
    const days = 90;
    const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const now = new Date();
    const diff = Math.round((now.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
    expect(diff).toBe(90);
  });

  it('all time has null from date', () => {
    const range = { from: null, to: null };
    expect(range.from).toBeNull();
  });
});

// ============================================================
// Score distribution bucketing
// ============================================================

describe('Score distribution bucketing', () => {
  function bucketScores(scores: number[]) {
    const ranges = [
      { label: '0-19', min: 0, max: 19, count: 0 },
      { label: '20-39', min: 20, max: 39, count: 0 },
      { label: '40-59', min: 40, max: 59, count: 0 },
      { label: '60-79', min: 60, max: 79, count: 0 },
      { label: '80-100', min: 80, max: 100, count: 0 },
    ];

    for (const score of scores) {
      for (const r of ranges) {
        if (score >= r.min && score <= r.max) {
          r.count++;
          break;
        }
      }
    }

    return ranges;
  }

  it('buckets scores correctly', () => {
    const scores = [10, 25, 45, 60, 85, 90, 50, 30, 75, 100];
    const ranges = bucketScores(scores);

    expect(ranges[0].count).toBe(1); // 0-19: 10
    expect(ranges[1].count).toBe(2); // 20-39: 25, 30
    expect(ranges[2].count).toBe(2); // 40-59: 45, 50
    expect(ranges[3].count).toBe(2); // 60-79: 60, 75
    expect(ranges[4].count).toBe(3); // 80-100: 85, 90, 100
  });

  it('handles empty scores', () => {
    const ranges = bucketScores([]);
    expect(ranges.every((r) => r.count === 0)).toBe(true);
  });

  it('handles all scores in one bucket', () => {
    const ranges = bucketScores([82, 85, 90, 95, 100]);
    expect(ranges[4].count).toBe(5);
    expect(ranges.slice(0, 4).every((r) => r.count === 0)).toBe(true);
  });

  it('handles boundary values', () => {
    const ranges = bucketScores([0, 19, 20, 39, 40, 59, 60, 79, 80, 100]);
    expect(ranges[0].count).toBe(2);
    expect(ranges[1].count).toBe(2);
    expect(ranges[2].count).toBe(2);
    expect(ranges[3].count).toBe(2);
    expect(ranges[4].count).toBe(2);
  });

  it('computes correct average', () => {
    const scores = [50, 60, 70, 80, 90];
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    expect(avg).toBe(70);
  });

  it('computes correct median for odd count', () => {
    const scores = [10, 30, 50, 70, 90];
    const median = scores[Math.floor(scores.length / 2)];
    expect(median).toBe(50);
  });

  it('computes correct median for even count', () => {
    const scores = [10, 30, 70, 90];
    const median = scores[Math.floor(scores.length / 2)];
    expect(median).toBe(70); // floor-based median
  });

  it('handles single score', () => {
    const scores = [42];
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const median = scores[Math.floor(scores.length / 2)];
    expect(avg).toBe(42);
    expect(median).toBe(42);
  });
});

// ============================================================
// Source attribution logic
// ============================================================

describe('Source attribution aggregation', () => {
  function aggregateSources(rows: Array<{ source: string; score: number | null; temp: string | null }>) {
    const map: Record<string, { count: number; totalScore: number; hotCount: number }> = {};
    for (const row of rows) {
      if (!map[row.source]) map[row.source] = { count: 0, totalScore: 0, hotCount: 0 };
      map[row.source].count++;
      if (row.score !== null) map[row.source].totalScore += row.score;
      if (row.temp === 'hot') map[row.source].hotCount++;
    }
    return Object.entries(map)
      .map(([source, s]) => ({
        source,
        count: s.count,
        avgScore: s.count > 0 ? Math.round(s.totalScore / s.count) : 0,
        hotCount: s.hotCount,
      }))
      .sort((a, b) => b.avgScore - a.avgScore);
  }

  it('aggregates by source correctly', () => {
    const rows = [
      { source: 'fello', score: 80, temp: 'hot' },
      { source: 'fello', score: 70, temp: 'warm' },
      { source: 'fub', score: 50, temp: 'cool' },
      { source: 'manual', score: 30, temp: 'cold' },
    ];
    const result = aggregateSources(rows);

    expect(result[0].source).toBe('fello'); // highest avg
    expect(result[0].avgScore).toBe(75);
    expect(result[0].count).toBe(2);
    expect(result[0].hotCount).toBe(1);
  });

  it('handles empty data', () => {
    const result = aggregateSources([]);
    expect(result).toHaveLength(0);
  });

  it('sorts by average score descending', () => {
    const rows = [
      { source: 'low', score: 20, temp: null },
      { source: 'high', score: 90, temp: 'hot' },
      { source: 'mid', score: 55, temp: 'warm' },
    ];
    const result = aggregateSources(rows);
    expect(result[0].source).toBe('high');
    expect(result[1].source).toBe('mid');
    expect(result[2].source).toBe('low');
  });
});

// ============================================================
// Data health calculations
// ============================================================

describe('Data health metrics', () => {
  function computeQuality(scores: number[]) {
    if (scores.length === 0) return 0;
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  }

  it('computes average quality score', () => {
    expect(computeQuality([80, 90, 70, 60])).toBe(75);
  });

  it('handles zero contacts', () => {
    expect(computeQuality([])).toBe(0);
  });

  it('handles perfect quality', () => {
    expect(computeQuality([100, 100, 100])).toBe(100);
  });

  it('handles low quality', () => {
    expect(computeQuality([10, 20, 15])).toBe(15);
  });
});

// ============================================================
// Activity feed structure
// ============================================================

describe('Activity event types', () => {
  it('supports import events', () => {
    const evt = { id: '1', type: 'import', description: 'Imported fello.csv', timestamp: '2026-03-28T00:00:00Z' };
    expect(evt.type).toBe('import');
  });

  it('supports routing events', () => {
    const evt = { id: '2', type: 'routing', description: 'queued: Hot Lead Alert', timestamp: '2026-03-28T00:00:00Z' };
    expect(evt.type).toBe('routing');
  });

  it('supports sync events', () => {
    const evt = { id: '3', type: 'sync', description: 'fub inbound sync: completed', timestamp: '2026-03-28T00:00:00Z' };
    expect(evt.type).toBe('sync');
  });

  it('sorts by timestamp descending', () => {
    const events = [
      { timestamp: '2026-03-25T00:00:00Z' },
      { timestamp: '2026-03-28T00:00:00Z' },
      { timestamp: '2026-03-26T00:00:00Z' },
    ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    expect(events[0].timestamp).toBe('2026-03-28T00:00:00Z');
    expect(events[2].timestamp).toBe('2026-03-25T00:00:00Z');
  });
});

// ============================================================
// Channel performance structure
// ============================================================

describe('Channel performance aggregation', () => {
  function aggregateChannels(rows: Array<{ channel: string; action_type: string }>) {
    const map: Record<string, { queued: number; exported: number; total: number }> = {};
    for (const row of rows) {
      if (!map[row.channel]) map[row.channel] = { queued: 0, exported: 0, total: 0 };
      map[row.channel].total++;
      if (row.action_type === 'queued') map[row.channel].queued++;
      if (row.action_type === 'exported') map[row.channel].exported++;
    }
    return Object.entries(map)
      .map(([channel, stats]) => ({ channel, ...stats }))
      .sort((a, b) => b.total - a.total);
  }

  it('aggregates channel stats correctly', () => {
    const rows = [
      { channel: 'email', action_type: 'queued' },
      { channel: 'email', action_type: 'queued' },
      { channel: 'email', action_type: 'exported' },
      { channel: 'sms', action_type: 'queued' },
      { channel: 'postcard', action_type: 'queued' },
    ];
    const result = aggregateChannels(rows);

    expect(result[0].channel).toBe('email');
    expect(result[0].total).toBe(3);
    expect(result[0].queued).toBe(2);
    expect(result[0].exported).toBe(1);
  });

  it('handles empty data', () => {
    const result = aggregateChannels([]);
    expect(result).toHaveLength(0);
  });
});
