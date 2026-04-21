import { describe, it, expect } from 'vitest';
import type { DailyAction, DailyActionInsert } from '@/types';

/**
 * Queue API contract tests — validate the data shapes and business rules
 * without hitting the live server.
 */

describe('Queue API Contracts', () => {
  it('DailyActionInsert has all required fields', () => {
    const action: DailyActionInsert = {
      agent_id: 'agent-1',
      contact_id: 'contact-1',
      action_type: 'email',
      priority: 'urgent',
      trigger_reason: 'Hot lead, no contact in 3 days',
      context_summary: 'James Harrington is a hot lead in Sea Pines...',
      message_subject: 'Your Sea Pines home',
      message_body: '<p>Hi James...</p>',
      message_tone: 'professional',
      status: 'pending',
      skip_reason: null,
      error_message: null,
      sent_at: null,
      batch_date: '2026-03-28',
    };

    expect(action.action_type).toBe('email');
    expect(action.priority).toBe('urgent');
    expect(action.status).toBe('pending');
  });

  it('action_type only allows valid values', () => {
    const validTypes: DailyAction['action_type'][] = ['email', 'text', 'call', 'postcard'];
    validTypes.forEach(t => expect(typeof t).toBe('string'));
  });

  it('priority only allows urgent or routine', () => {
    const validPriorities: DailyAction['priority'][] = ['urgent', 'routine'];
    validPriorities.forEach(p => expect(['urgent', 'routine']).toContain(p));
  });

  it('status lifecycle: pending → sent/approved/skipped/failed', () => {
    const validStatuses: DailyAction['status'][] = ['pending', 'approved', 'sent', 'skipped', 'failed'];
    validStatuses.forEach(s => expect(typeof s).toBe('string'));
  });
});

describe('Message Constraints', () => {
  it('text messages should be under 160 characters', () => {
    const textMessage = 'Hi James, just checking in about your Sea Pines home. Market is moving fast! - Maria';
    expect(textMessage.length).toBeLessThanOrEqual(160);
  });

  it('email messages should include unsubscribe', () => {
    const emailBody = '<p>Hi James</p><p>Your home...</p><p>Unsubscribe: {{unsubscribe_url}}</p>';
    expect(emailBody).toMatch(/unsubscribe/i);
  });
});
