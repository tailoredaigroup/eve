import { describe, it, expect } from 'vitest';
import type {
  Agent,
  Contact,
  ContactSource,
  LeadTemperature,
  LeadStage,
  MarketingChannel,
  AgentRole,
  ScoreComponents,
  ContactEvent,
  ContactEventType,
  ActorType,
  ContextNote,
  ContextNoteEntityType,
  ContactIntelligence,
  StalenessConfig,
  JobRun,
  ScoreTrajectory,
  RelationshipHealth,
} from '@/types';

// These tests verify that our TypeScript types are consistent and usable.
// They serve as living documentation of the data model.

describe('Database Types', () => {
  it('Agent type has all required fields', () => {
    const agent: Agent = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      auth_user_id: 'user_123',
      first_name: 'Sample',
      last_name: 'Testman',
      email: 'sample@example.com',
      phone: '843-555-0100',
      fello_user_id: null,
      fub_user_id: null,
      role: 'admin',
      is_active: true,
      round_robin_weight: 2,
      created_at: '2026-03-27T00:00:00Z',
      updated_at: '2026-03-27T00:00:00Z',
    };
    expect(agent.first_name).toBe('Sample');
    expect(agent.role).toBe('admin');
  });

  it('Contact type has all required fields', () => {
    const contact: Contact = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      first_name: 'John',
      last_name: 'Smith',
      email: 'john@example.com',
      email_status: 'valid',
      phone: '843-555-0123',
      phone_status: 'valid',
      phone_secondary: null,
      street_address: '123 Main St',
      city: 'Bluffton',
      state: 'SC',
      zip: '29910',
      county: 'Beaufort',
      community: 'Palmetto Bluff',
      property_value: 850000,
      equity_amount: 400000,
      equity_percentage: 47,
      mortgage_balance: 450000,
      ltv_ratio: 53,
      years_owned: 8,
      last_sold_date: '2018-06-15',
      last_sold_price: 650000,
      fello_lead_score: 85,
      fello_propensity_score: 'high',
      ncc_composite_score: 82,
      lead_temperature: 'hot',
      assigned_agent_id: '550e8400-e29b-41d4-a716-446655440000',
      lead_stage: 'qualified',
      tags: ['high-value', 'golf-community'],
      segments: ['equity-rich'],
      original_source: 'fello',
      source_detail: 'fello_home_value_lead',
      original_source_date: '2026-03-20T00:00:00Z',
      email_opted_in: true,
      sms_opted_in: false,
      mail_opted_in: true,
      do_not_contact: false,
      last_email_open: '2026-03-25T10:00:00Z',
      last_email_click: null,
      last_dashboard_view: '2026-03-26T14:00:00Z',
      last_form_submission: null,
      last_website_visit: '2026-03-26T14:00:00Z',
      last_agent_contact: null,
      total_interactions: 5,
      fello_contact_id: 'fello_123',
      fub_contact_id: 'fub_456',
      data_quality_score: 78,
      last_cleaned_at: '2026-03-27T00:00:00Z',
      created_at: '2026-03-20T00:00:00Z',
      updated_at: '2026-03-27T00:00:00Z',
    };
    expect(contact.ncc_composite_score).toBe(82);
    expect(contact.lead_temperature).toBe('hot');
    expect(contact.tags).toContain('high-value');
  });

  it('ContactSource covers all valid sources', () => {
    const sources: ContactSource[] = [
      'fello', 'fub', 'website', 'facebook',
      'zillow', 'realtor_com', 'open_house', 'manual',
    ];
    expect(sources).toHaveLength(8);
  });

  it('LeadTemperature covers all valid temperatures', () => {
    const temps: LeadTemperature[] = ['hot', 'warm', 'cool', 'cold', 'dead'];
    expect(temps).toHaveLength(5);
  });

  it('LeadStage covers the full pipeline', () => {
    const stages: LeadStage[] = [
      'new', 'contacted', 'engaged', 'qualified',
      'appointment_set', 'listing_signed', 'under_contract',
      'closed', 'lost', 'nurture',
    ];
    expect(stages).toHaveLength(10);
  });

  it('MarketingChannel covers all channels', () => {
    const channels: MarketingChannel[] = [
      'email', 'postcard', 'facebook_ad', 'google_ad',
      'sms', 'ringless_voicemail', 'phone_call',
    ];
    expect(channels).toHaveLength(7);
  });

  it('AgentRole has admin and agent', () => {
    const roles: AgentRole[] = ['admin', 'agent'];
    expect(roles).toHaveLength(2);
  });

  it('ScoreComponents has all score dimensions', () => {
    const components: ScoreComponents = {
      fello_lead_score: 30,
      fello_propensity: 20,
      engagement_recency: 20,
      data_completeness: 10,
      property_value_tier: 10,
      source_quality: 10,
    };
    const total = Object.values(components).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
  });

  it('ContactEvent type has all required fields', () => {
    const event: ContactEvent = {
      id: '550e8400-e29b-41d4-a716-446655440010',
      contact_id: '550e8400-e29b-41d4-a716-446655440001',
      event_type: 'stage_change',
      field_name: 'lead_stage',
      old_value: 'new',
      new_value: 'engaged',
      metadata: {},
      actor_type: 'agent',
      actor_id: 'user-123',
      created_at: '2026-04-01T12:00:00Z',
    };
    expect(event.event_type).toBe('stage_change');
    expect(event.actor_type).toBe('agent');
  });

  it('ContactEventType covers all event types', () => {
    const types: ContactEventType[] = [
      'stage_change', 'temperature_change', 'score_change',
      'assignment_change', 'tag_change', 'agent_contact', 'field_change',
    ];
    expect(types).toHaveLength(7);
  });

  it('ActorType covers system and agent', () => {
    const actors: ActorType[] = ['system', 'agent'];
    expect(actors).toHaveLength(2);
  });

  it('ContextNote type has all required fields', () => {
    const note: ContextNote = {
      id: '550e8400-e29b-41d4-a716-446655440020',
      entity_type: 'contact',
      entity_id: '550e8400-e29b-41d4-a716-446655440001',
      note: 'Agent is on leave until April 15',
      is_active: true,
      created_by: '550e8400-e29b-41d4-a716-446655440000',
      expires_at: '2026-04-15T00:00:00Z',
      created_at: '2026-04-02T00:00:00Z',
      updated_at: '2026-04-02T00:00:00Z',
    };
    expect(note.entity_type).toBe('contact');
    expect(note.is_active).toBe(true);
    expect(note.expires_at).toBeDefined();
  });

  it('ContextNoteEntityType covers contact and agent', () => {
    const types: ContextNoteEntityType[] = ['contact', 'agent'];
    expect(types).toHaveLength(2);
  });

  it('ContactIntelligence type has all required fields', () => {
    const intel: ContactIntelligence = {
      contact_id: '550e8400-e29b-41d4-a716-446655440001',
      score_trajectory: 'rising',
      score_30d_delta: 8,
      last_meaningful_contact_at: '2026-04-01T12:00:00Z',
      last_contact_note: 'Great conversation',
      days_since_contact: 1,
      relationship_health: 'strong',
      key_events_since_last_contact: [],
      needs_attention: false,
      attention_reason: null,
      is_stale: false,
      stale_reason: null,
      computed_at: '2026-04-02T00:00:00Z',
    };
    expect(intel.score_trajectory).toBe('rising');
    expect(intel.needs_attention).toBe(false);
  });

  it('ScoreTrajectory covers all values', () => {
    const vals: ScoreTrajectory[] = ['rising', 'falling', 'stable'];
    expect(vals).toHaveLength(3);
  });

  it('RelationshipHealth covers all values', () => {
    const vals: RelationshipHealth[] = ['strong', 'cooling', 'cold', 'lost'];
    expect(vals).toHaveLength(4);
  });

  it('StalenessConfig type has required fields', () => {
    const config: StalenessConfig = {
      id: 'config-1',
      lead_temperature: 'hot',
      stale_days: 3,
      escalation_days: 1,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    expect(config.stale_days).toBe(3);
  });

  it('JobRun type has required fields', () => {
    const job: JobRun = {
      id: 'job-1',
      job_name: 'compute-intelligence',
      run_date: '2026-04-02',
      status: 'completed',
      started_at: '2026-04-02T05:00:00Z',
      completed_at: '2026-04-02T05:01:00Z',
      records_processed: 100,
      metadata: {},
    };
    expect(job.status).toBe('completed');
  });
});
