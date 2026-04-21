import { describe, it, expect } from 'vitest';
import { evaluateTriggers, prioritizeActions, type TriggeredAction } from '@/lib/batch/triggers';
import type { Contact } from '@/types';

function makeContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 'c-' + Math.random().toString(36).slice(2, 8),
    first_name: 'Test', last_name: 'Contact',
    email: 'test@example.com', email_status: null,
    phone: '8431234567', phone_status: null, phone_secondary: null,
    street_address: '123 Main St', city: 'Bluffton', state: 'SC',
    zip: '29910', county: null, community: 'Old Town',
    property_value: 300000, equity_amount: 150000,
    equity_percentage: 50, mortgage_balance: null,
    ltv_ratio: null, years_owned: 5,
    last_sold_date: null, last_sold_price: null,
    fello_lead_score: 60, fello_propensity_score: 'medium',
    ncc_composite_score: 65, lead_temperature: 'warm',
    assigned_agent_id: 'agent-1', lead_stage: 'new',
    tags: [], segments: [],
    original_source: 'fello', source_detail: null,
    original_source_date: null,
    email_opted_in: true, sms_opted_in: true,
    mail_opted_in: true, do_not_contact: false,
    last_email_open: null, last_email_click: null,
    last_dashboard_view: null, last_form_submission: null,
    last_website_visit: null, last_agent_contact: null,
    total_interactions: 0,
    fello_contact_id: null, fub_contact_id: null,
    data_quality_score: null, last_cleaned_at: null,
    created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86400000).toISOString();
}

// ============================================================
// TRIGGER EVALUATION TESTS
// ============================================================

describe('Trigger Evaluation', () => {
  describe('URGENT: Hot lead with no contact in 48+ hours', () => {
    it('fires for hot lead with no recent contact', () => {
      const contact = makeContact({
        lead_temperature: 'hot', ncc_composite_score: 85,
        last_agent_contact: daysAgo(3),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.length).toBeGreaterThan(0);
      expect(actions[0].priority).toBe('urgent');
      expect(actions[0].triggerReason).toContain('Hot lead');
    });

    it('does NOT fire for hot lead contacted yesterday', () => {
      const contact = makeContact({
        lead_temperature: 'hot', ncc_composite_score: 85,
        last_agent_contact: daysAgo(1),
      });
      const actions = evaluateTriggers(contact, null);
      const hotTriggers = actions.filter(a => a.triggerReason.includes('Hot lead'));
      expect(hotTriggers.length).toBe(0);
    });

    it('generates both email and call actions for hot lead with email+phone', () => {
      const contact = makeContact({
        lead_temperature: 'hot', ncc_composite_score: 90,
        last_agent_contact: daysAgo(5),
        email: 'hot@example.com', phone: '8431234567',
      });
      const actions = evaluateTriggers(contact, null);
      const types = actions.map(a => a.actionType);
      expect(types).toContain('email');
      expect(types).toContain('call');
    });
  });

  describe('URGENT: New lead (created in last 24 hours)', () => {
    it('fires for newly created contact', () => {
      const contact = makeContact({
        created_at: new Date().toISOString(),
        lead_temperature: 'warm',
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.some(a => a.triggerReason.includes('New lead'))).toBe(true);
      expect(actions[0].priority).toBe('urgent');
    });

    it('does NOT fire for contact created 2 days ago', () => {
      const contact = makeContact({
        created_at: daysAgo(2),
        lead_temperature: 'warm',
      });
      const actions = evaluateTriggers(contact, null);
      const newTriggers = actions.filter(a => a.triggerReason.includes('New lead'));
      expect(newTriggers.length).toBe(0);
    });

    it('does NOT fire for dead leads', () => {
      const contact = makeContact({
        created_at: new Date().toISOString(),
        lead_temperature: 'dead',
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.filter(a => a.triggerReason.includes('New lead')).length).toBe(0);
    });
  });

  describe('URGENT: Score increased by 15+', () => {
    it('fires when score jumped 15+ points', () => {
      const contact = makeContact({
        ncc_composite_score: 75,
        email: 'test@example.com', email_opted_in: true,
        lead_temperature: 'warm',
        last_agent_contact: daysAgo(1), // recent contact prevents hot trigger
        created_at: daysAgo(30),
      });
      const actions = evaluateTriggers(contact, 55);
      expect(actions.some(a => a.triggerReason.includes('Score jumped'))).toBe(true);
    });

    it('does NOT fire for score increase under 15', () => {
      const contact = makeContact({
        ncc_composite_score: 65,
        lead_temperature: 'warm',
        last_agent_contact: daysAgo(1),
        created_at: daysAgo(30),
      });
      const actions = evaluateTriggers(contact, 55);
      expect(actions.filter(a => a.triggerReason.includes('Score jumped')).length).toBe(0);
    });
  });

  describe('ROUTINE: Warm lead nurture window', () => {
    it('fires for warm lead with 7-30 day gap', () => {
      const contact = makeContact({
        lead_temperature: 'warm', ncc_composite_score: 65,
        last_agent_contact: daysAgo(10),
        created_at: daysAgo(30),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.some(a => a.triggerReason.includes('nurture window'))).toBe(true);
      expect(actions[0].priority).toBe('routine');
    });

    it('does NOT fire for warm lead contacted 3 days ago', () => {
      const contact = makeContact({
        lead_temperature: 'warm',
        last_agent_contact: daysAgo(3),
        created_at: daysAgo(30),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.filter(a => a.triggerReason.includes('nurture')).length).toBe(0);
    });
  });

  describe('ROUTINE: High equity, long ownership', () => {
    it('fires for 50%+ equity, 7+ years owned, 30+ days no contact', () => {
      const contact = makeContact({
        equity_percentage: 65, years_owned: 12,
        last_agent_contact: daysAgo(45),
        lead_temperature: 'cool',
        created_at: daysAgo(60),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.some(a => a.triggerReason.includes('High equity'))).toBe(true);
    });

    it('does NOT fire for low equity', () => {
      const contact = makeContact({
        equity_percentage: 30, years_owned: 12,
        last_agent_contact: daysAgo(45),
        lead_temperature: 'cool',
        created_at: daysAgo(60),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.filter(a => a.triggerReason.includes('High equity')).length).toBe(0);
    });
  });

  describe('ROUTINE: Cold reactivation', () => {
    it('fires for cold lead, 90+ days inactive, valid email', () => {
      const contact = makeContact({
        lead_temperature: 'cold', ncc_composite_score: 25,
        last_agent_contact: daysAgo(120),
        email: 'cold@example.com', email_opted_in: true,
        created_at: daysAgo(180),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.some(a => a.triggerReason.includes('Cold lead reactivation'))).toBe(true);
    });

    it('does NOT fire for cold lead without email', () => {
      const contact = makeContact({
        lead_temperature: 'cold',
        last_agent_contact: daysAgo(120),
        email: null, email_opted_in: false,
        created_at: daysAgo(180),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.length).toBe(0);
    });
  });

  describe('DNC / Opt-in enforcement', () => {
    it('generates ZERO actions for DNC contacts', () => {
      const contact = makeContact({
        do_not_contact: true,
        lead_temperature: 'hot', ncc_composite_score: 95,
        last_agent_contact: daysAgo(10),
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.length).toBe(0);
    });

    it('skips email action when email_opted_in is false', () => {
      const contact = makeContact({
        lead_temperature: 'hot', ncc_composite_score: 90,
        last_agent_contact: daysAgo(5),
        email: 'test@example.com', email_opted_in: false,
        phone: '8431234567',
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.filter(a => a.actionType === 'email').length).toBe(0);
      // But call should still fire
      expect(actions.filter(a => a.actionType === 'call').length).toBe(1);
    });

    it('generates no call action for contact without phone', () => {
      const contact = makeContact({
        lead_temperature: 'hot', ncc_composite_score: 90,
        last_agent_contact: daysAgo(5),
        email: 'test@example.com', email_opted_in: true,
        phone: null,
      });
      const actions = evaluateTriggers(contact, null);
      expect(actions.filter(a => a.actionType === 'call').length).toBe(0);
    });
  });
});

// ============================================================
// PRIORITIZATION & CAPPING TESTS
// ============================================================

describe('Priority Ordering & Caps', () => {
  it('urgent actions come before routine', () => {
    const actions: TriggeredAction[] = [
      { contact: makeContact({ ncc_composite_score: 30 }), actionType: 'email', priority: 'routine', triggerReason: 'Routine', messageTone: 'friendly' },
      { contact: makeContact({ ncc_composite_score: 90 }), actionType: 'email', priority: 'urgent', triggerReason: 'Urgent', messageTone: 'urgent' },
      { contact: makeContact({ ncc_composite_score: 50 }), actionType: 'email', priority: 'routine', triggerReason: 'Routine', messageTone: 'friendly' },
    ];
    const sorted = prioritizeActions(actions);
    expect(sorted[0].priority).toBe('urgent');
  });

  it('within same priority, sorts by score descending', () => {
    const actions: TriggeredAction[] = [
      { contact: makeContact({ ncc_composite_score: 60 }), actionType: 'email', priority: 'routine', triggerReason: 'R', messageTone: 'friendly' },
      { contact: makeContact({ ncc_composite_score: 80 }), actionType: 'email', priority: 'routine', triggerReason: 'R', messageTone: 'friendly' },
      { contact: makeContact({ ncc_composite_score: 40 }), actionType: 'email', priority: 'routine', triggerReason: 'R', messageTone: 'friendly' },
    ];
    const sorted = prioritizeActions(actions);
    expect(sorted[0].contact.ncc_composite_score).toBe(80);
    expect(sorted[1].contact.ncc_composite_score).toBe(60);
    expect(sorted[2].contact.ncc_composite_score).toBe(40);
  });

  it('caps total actions at 15', () => {
    const actions: TriggeredAction[] = Array.from({ length: 20 }, (_, i) => ({
      contact: makeContact({ ncc_composite_score: 50 + i }),
      actionType: 'email' as const,
      priority: 'routine' as const,
      triggerReason: 'R',
      messageTone: 'friendly' as const,
    }));
    const sorted = prioritizeActions(actions);
    expect(sorted.length).toBe(15);
  });

  it('caps cold reactivation at 3 per agent', () => {
    const actions: TriggeredAction[] = Array.from({ length: 6 }, (_, i) => ({
      contact: makeContact({ ncc_composite_score: 20 + i }),
      actionType: 'email' as const,
      priority: 'routine' as const,
      triggerReason: 'Cold lead reactivation — 120 days',
      messageTone: 'friendly' as const,
    }));
    const sorted = prioritizeActions(actions);
    expect(sorted.length).toBe(3);
  });

  it('cold cap does not affect non-cold actions', () => {
    const warmActions: TriggeredAction[] = Array.from({ length: 5 }, (_, i) => ({
      contact: makeContact({ ncc_composite_score: 60 + i }),
      actionType: 'email' as const,
      priority: 'routine' as const,
      triggerReason: 'Warm nurture',
      messageTone: 'friendly' as const,
    }));
    const coldActions: TriggeredAction[] = Array.from({ length: 5 }, (_, i) => ({
      contact: makeContact({ ncc_composite_score: 20 + i }),
      actionType: 'email' as const,
      priority: 'routine' as const,
      triggerReason: 'Cold lead reactivation — 90 days',
      messageTone: 'friendly' as const,
    }));
    const sorted = prioritizeActions([...warmActions, ...coldActions]);
    const warmCount = sorted.filter(a => a.triggerReason.includes('Warm')).length;
    const coldCount = sorted.filter(a => a.triggerReason.includes('Cold')).length;
    expect(warmCount).toBe(5);
    expect(coldCount).toBe(3);
  });
});

// ============================================================
// EDGE CASES
// ============================================================

describe('Edge Cases', () => {
  it('contact with 0 actionable triggers returns empty', () => {
    const contact = makeContact({
      lead_temperature: 'warm',
      last_agent_contact: daysAgo(3), // too recent for nurture
      created_at: daysAgo(30), // not new
      equity_percentage: 20, // too low for equity trigger
    });
    const actions = evaluateTriggers(contact, 65); // no score change
    expect(actions.length).toBe(0);
  });

  it('contact with null last_agent_contact treated as never contacted', () => {
    const contact = makeContact({
      lead_temperature: 'warm', ncc_composite_score: 65,
      last_agent_contact: null,
      created_at: daysAgo(30),
    });
    const actions = evaluateTriggers(contact, null);
    // Should trigger warm nurture (Infinity days since contact)
    expect(actions.length).toBeGreaterThan(0);
  });

  it('prioritizeActions handles empty array', () => {
    expect(prioritizeActions([])).toEqual([]);
  });
});
