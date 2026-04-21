import { describe, it, expect } from 'vitest';
import * as crypto from 'crypto';
import {
  verifyWebhookSignature,
  type FubWebhookPayload,
} from '@/lib/integrations/fub-webhook';

describe('verifyWebhookSignature', () => {
  const secret = 'test-webhook-secret-123';

  function sign(payload: string): string {
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  it('accepts valid signature', () => {
    const payload = '{"event":"new_lead","resourceId":123}';
    const signature = sign(payload);
    expect(verifyWebhookSignature(payload, signature, secret)).toBe(true);
  });

  it('rejects invalid signature', () => {
    const payload = '{"event":"new_lead","resourceId":123}';
    const badSig = 'deadbeef'.repeat(8);
    expect(verifyWebhookSignature(payload, badSig, secret)).toBe(false);
  });

  it('rejects tampered payload', () => {
    const original = '{"event":"new_lead","resourceId":123}';
    const tampered = '{"event":"new_lead","resourceId":999}';
    const signature = sign(original);
    expect(verifyWebhookSignature(tampered, signature, secret)).toBe(false);
  });

  it('works with different secrets', () => {
    const payload = '{"test":true}';
    const sig1 = sign(payload);
    const otherSecret = 'other-secret';
    const sig2 = crypto.createHmac('sha256', otherSecret).update(payload).digest('hex');
    expect(sig1).not.toBe(sig2);
    expect(verifyWebhookSignature(payload, sig1, secret)).toBe(true);
    expect(verifyWebhookSignature(payload, sig2, secret)).toBe(false);
  });

  it('rejects wrong-length signature without throwing', () => {
    const payload = '{"event":"new_lead","resourceId":123}';
    // Short signature (not 64 hex chars)
    expect(verifyWebhookSignature(payload, 'tooshort', secret)).toBe(false);
    // Long signature
    expect(verifyWebhookSignature(payload, 'a'.repeat(128), secret)).toBe(false);
    // Empty signature
    expect(verifyWebhookSignature(payload, '', secret)).toBe(false);
  });

  it('handles empty payload', () => {
    const payload = '';
    const signature = sign(payload);
    expect(verifyWebhookSignature(payload, signature, secret)).toBe(true);
  });
});

describe('FubWebhookPayload typing', () => {
  it('accepts new_lead payload', () => {
    const payload: FubWebhookPayload = {
      event: 'new_lead',
      resourceId: 12345,
      data: {
        person: {
          id: 12345,
          firstName: 'John',
          lastName: 'Smith',
          emails: [{ value: 'john@test.com', type: 'home' }],
          phones: [{ value: '555-0100', type: 'mobile' }],
          addresses: [],
          stage: 'New Lead',
          tags: [],
          assignedTo: null,
          assignedLenderName: null,
          source: 'Website',
          sourceUrl: null,
          contacted: false,
          price: null,
          lastActivity: null,
          created: '2026-03-28T00:00:00Z',
          updated: '2026-03-28T00:00:00Z',
        },
      },
      timestamp: '2026-03-28T00:00:00Z',
    };

    expect(payload.event).toBe('new_lead');
    expect(payload.data.person?.firstName).toBe('John');
  });

  it('accepts stage_change payload', () => {
    const payload: FubWebhookPayload = {
      event: 'stage_change',
      resourceId: 12345,
      data: { stage: 'Qualified' },
      timestamp: '2026-03-28T00:00:00Z',
    };

    expect(payload.event).toBe('stage_change');
    expect(payload.data.stage).toBe('Qualified');
  });

  it('accepts note_added payload', () => {
    const payload: FubWebhookPayload = {
      event: 'note_added',
      resourceId: 12345,
      data: { note: { subject: 'Call notes', body: 'Spoke with Maria' } },
      timestamp: '2026-03-28T00:00:00Z',
    };

    expect(payload.data.note?.subject).toBe('Call notes');
  });

  it('accepts tag_added payload', () => {
    const payload: FubWebhookPayload = {
      event: 'tag_added',
      resourceId: 12345,
      data: { tag: 'hot-prospect' },
      timestamp: '2026-03-28T00:00:00Z',
    };

    expect(payload.data.tag).toBe('hot-prospect');
  });
});
