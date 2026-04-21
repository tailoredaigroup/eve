import { describe, it, expect } from 'vitest';
import { alertPreferencesUpdateSchema } from '@/lib/validators/alerts';

describe('Alert Preferences Validation', () => {
  it('accepts valid preferences', () => {
    const result = alertPreferencesUpdateSchema.safeParse({
      email_enabled: true,
      slack_enabled: true,
      slack_webhook_url: 'https://hooks.slack.com/services/T00/B00/xxx',
      alert_types: ['hot_lead', 'stale_lead'],
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid slack webhook URL', () => {
    const result = alertPreferencesUpdateSchema.safeParse({
      slack_webhook_url: 'not-a-url',
    });
    expect(result.success).toBe(false);
  });

  it('accepts null slack webhook URL', () => {
    const result = alertPreferencesUpdateSchema.safeParse({
      slack_webhook_url: null,
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid alert types', () => {
    const result = alertPreferencesUpdateSchema.safeParse({
      alert_types: ['hot_lead', 'invalid_type'],
    });
    expect(result.success).toBe(false);
  });

  it('accepts partial updates', () => {
    const result = alertPreferencesUpdateSchema.safeParse({
      email_enabled: false,
    });
    expect(result.success).toBe(true);
  });
});
