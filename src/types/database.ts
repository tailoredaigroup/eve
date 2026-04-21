// NCC Clearinghouse: Database Types
// These types mirror the Supabase schema exactly

export type AgentRole = 'admin' | 'coordinator' | 'agent';

export type EmailStatus = 'valid' | 'invalid' | 'unknown' | 'bounced';
export type PhoneStatus = 'valid' | 'dnc' | 'invalid' | 'unknown';
export type PropensityScore = 'high' | 'medium' | 'low';
export type LeadTemperature = 'hot' | 'warm' | 'cool' | 'cold' | 'dead';

export type LeadStage =
  | 'new'
  | 'contacted'
  | 'engaged'
  | 'qualified'
  | 'appointment_set'
  | 'listing_signed'
  | 'under_contract'
  | 'closed'
  | 'lost'
  | 'nurture';

export type ContactSource =
  | 'fello'
  | 'fub'
  | 'website'
  | 'facebook'
  | 'zillow'
  | 'realtor_com'
  | 'open_house'
  | 'manual';

export type MarketingChannel =
  | 'email'
  | 'postcard'
  | 'facebook_ad'
  | 'google_ad'
  | 'sms'
  | 'ringless_voicemail'
  | 'phone_call';

export type IngestionStatus =
  | 'pending'
  | 'processing'
  | 'matched'
  | 'created'
  | 'failed'
  | 'duplicate';

export type ImportBatchStatus = 'uploading' | 'processing' | 'complete' | 'failed';

// ============================================================
// Table Row Types
// ============================================================

export interface Agent {
  id: string;
  auth_user_id: string | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  fello_user_id: string | null;
  fub_user_id: string | null;
  role: AgentRole;
  is_active: boolean;
  is_realtor: boolean;
  round_robin_weight: number;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;

  // Identity
  first_name: string;
  last_name: string;
  email: string | null;
  email_status: EmailStatus | null;
  phone: string | null;
  phone_status: PhoneStatus | null;
  phone_secondary: string | null;

  // Address
  street_address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  county: string | null;
  community: string | null;

  // Property Intelligence
  property_value: number | null;
  equity_amount: number | null;
  equity_percentage: number | null;
  mortgage_balance: number | null;
  ltv_ratio: number | null;
  years_owned: number | null;
  last_sold_date: string | null;
  last_sold_price: number | null;

  // Scoring
  fello_lead_score: number | null;
  fello_propensity_score: PropensityScore | null;
  ncc_composite_score: number | null;
  lead_temperature: LeadTemperature | null;

  // Assignment
  assigned_agent_id: string | null;
  lead_stage: LeadStage;

  // Segmentation
  tags: string[];
  segments: string[];

  // Source
  original_source: ContactSource;
  source_detail: string | null;
  original_source_date: string | null;

  // Marketing preferences
  email_opted_in: boolean;
  sms_opted_in: boolean;
  mail_opted_in: boolean;
  do_not_contact: boolean;

  // Engagement
  last_email_open: string | null;
  last_email_click: string | null;
  last_dashboard_view: string | null;
  last_form_submission: string | null;
  last_website_visit: string | null;
  last_agent_contact: string | null;
  total_interactions: number;

  // External IDs
  fello_contact_id: string | null;
  fub_contact_id: string | null;

  // Metadata
  data_quality_score: number | null;
  last_cleaned_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface IngestionLogEntry {
  id: string;
  source: string;
  raw_data: Record<string, unknown>;
  status: IngestionStatus;
  matched_contact_id: string | null;
  error_message: string | null;
  batch_id: string | null;
  processed_at: string | null;
  created_at: string;
}

export interface ImportBatch {
  id: string;
  source: string;
  filename: string | null;
  total_records: number | null;
  processed: number;
  matched: number;
  created: number;
  failed: number;
  duplicates: number;
  status: ImportBatchStatus;
  uploaded_by: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface MarketingAction {
  id: string;
  contact_id: string;
  channel: MarketingChannel;
  action_type: string;
  campaign_name: string | null;
  content_summary: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface RoutingRule {
  id: string;
  name: string;
  description: string | null;
  priority: number;
  is_active: boolean;
  conditions: Record<string, unknown>;
  channel: MarketingChannel;
  action_template: string | null;
  delay_hours: number;
  created_at: string;
  updated_at: string;
}

export interface ScoreHistoryEntry {
  id: string;
  contact_id: string;
  composite_score: number;
  lead_temperature: LeadTemperature;
  score_components: ScoreComponents;
  created_at: string;
}

// ============================================================
// Composite types
// ============================================================

export interface ScoreComponents {
  fello_lead_score: number;
  fello_propensity: number;
  engagement_recency: number;
  data_completeness: number;
  property_value_tier: number;
  source_quality: number;
}

export interface ContactWithAgent extends Contact {
  agent: Pick<Agent, 'id' | 'first_name' | 'last_name' | 'email'> | null;
}

// ============================================================
// Insert/Update types (omit auto-generated fields)
// ============================================================

export type AgentInsert = Omit<Agent, 'id' | 'created_at' | 'updated_at'>;
export type AgentUpdate = Partial<Omit<Agent, 'id' | 'created_at' | 'updated_at'>>;

export type ContactInsert = Omit<Contact, 'id' | 'created_at' | 'updated_at'>;
export type ContactUpdate = Partial<Omit<Contact, 'id' | 'created_at' | 'updated_at'>>;

export type IngestionLogInsert = Omit<IngestionLogEntry, 'id' | 'created_at'>;
export type ImportBatchInsert = Omit<ImportBatch, 'id' | 'created_at' | 'completed_at'>;
export type MarketingActionInsert = Omit<MarketingAction, 'id' | 'created_at'>;
export type RoutingRuleInsert = Omit<RoutingRule, 'id' | 'created_at' | 'updated_at'>;

// ============================================================
// Daily Action Queue (Slice 9)
// ============================================================

export type ActionType = 'email' | 'text' | 'call' | 'postcard';
export type ActionPriority = 'urgent' | 'routine';
export type ActionStatus = 'pending' | 'approved' | 'sent' | 'skipped' | 'failed';

export interface DailyAction {
  id: string;
  agent_id: string;
  contact_id: string;
  action_type: ActionType;
  priority: ActionPriority;
  trigger_reason: string;
  context_summary: string;
  message_subject: string | null;
  message_body: string;
  message_tone: 'professional' | 'friendly' | 'urgent';
  status: ActionStatus;
  skip_reason: string | null;
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
  batch_date: string;
}

export type DailyActionInsert = Omit<DailyAction, 'id' | 'created_at'>;

export interface DailyActionWithContact extends DailyAction {
  contact: Pick<Contact, 'first_name' | 'last_name' | 'email' | 'phone' | 'community' | 'ncc_composite_score' | 'lead_temperature'>;
}

// ============================================================
// Audit Log
// ============================================================

export interface AuditLogEntry {
  id: string;
  user_id: string;
  action: string;
  target_ids: string[];
  metadata: Record<string, unknown>;
  created_at: string;
}

export type AuditLogInsert = Omit<AuditLogEntry, 'id' | 'created_at'>;

// ============================================================
// Contact Events (Intelligence Layer - Slice 0)
// ============================================================

export type ContactEventType =
  | 'stage_change'
  | 'temperature_change'
  | 'score_change'
  | 'assignment_change'
  | 'tag_change'
  | 'agent_contact'
  | 'field_change';

export type ActorType = 'system' | 'agent';

export interface ContactEvent {
  id: string;
  contact_id: string;
  event_type: ContactEventType;
  field_name: string | null;
  old_value: unknown;
  new_value: unknown;
  metadata: Record<string, unknown>;
  actor_type: ActorType;
  actor_id: string | null;
  created_at: string;
}

// ============================================================
// Context Notes (Intelligence Layer - Slice 1)
// ============================================================

export type ContextNoteEntityType = 'contact' | 'agent';

export interface ContextNote {
  id: string;
  entity_type: ContextNoteEntityType;
  entity_id: string;
  note: string;
  is_active: boolean;
  created_by: string;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ContextNoteInsert = Omit<ContextNote, 'id' | 'created_at' | 'updated_at'>;
export type ContextNoteUpdate = Partial<Pick<ContextNote, 'note' | 'is_active' | 'expires_at'>>;

// ============================================================
// Intelligence Layer (Slice 2)
// ============================================================

export type ScoreTrajectory = 'rising' | 'falling' | 'stable';
export type RelationshipHealth = 'strong' | 'cooling' | 'cold' | 'lost';
export type JobStatus = 'running' | 'completed' | 'failed';

export interface StalenessConfig {
  id: string;
  lead_temperature: string;
  stale_days: number;
  escalation_days: number;
  created_at: string;
  updated_at: string;
}

export interface ContactIntelligence {
  contact_id: string;
  score_trajectory: ScoreTrajectory | null;
  score_30d_delta: number;
  last_meaningful_contact_at: string | null;
  last_contact_note: string | null;
  days_since_contact: number | null;
  relationship_health: RelationshipHealth | null;
  key_events_since_last_contact: unknown[];
  needs_attention: boolean;
  attention_reason: string | null;
  is_stale: boolean;
  stale_reason: string | null;
  computed_at: string;
}

export interface JobRun {
  id: string;
  job_name: string;
  run_date: string;
  status: JobStatus;
  started_at: string;
  completed_at: string | null;
  records_processed: number;
  metadata: Record<string, unknown>;
}

// ============================================================
// Alert System (Slice 3)
// ============================================================

export type AlertType = 'hot_lead' | 'stale_lead' | 'score_spike' | 'unassigned_hot' | 'license_expiring' | 'eo_expiring' | 'ce_incomplete';
export type AlertChannel = 'email' | 'slack';
export type AlertStatus = 'pending' | 'sent' | 'failed' | 'dismissed';

export interface AlertEvent {
  id: string;
  contact_id: string;
  alert_type: AlertType;
  recipient_id: string;
  channel: AlertChannel;
  status: AlertStatus;
  dedup_key: string;
  message: string | null;
  sent_at: string | null;
  created_at: string;
}

export interface UserAlertPreferences {
  user_id: string;
  email_enabled: boolean;
  slack_enabled: boolean;
  slack_webhook_url: string | null;
  alert_types: AlertType[];
  created_at: string;
  updated_at: string;
}

// ============================================================
// Weekly Digest (Slice 6)
// ============================================================

export interface WeeklyDigest {
  id: string;
  week_start: string;
  content: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

// ============================================================
// Agent Compliance Profiles (Slice 10)
// ============================================================

export type LicenseType = 'associate' | 'broker' | 'broker_in_charge' | 'property_manager';
export type LicenseStatus = 'active' | 'inactive' | 'expired' | 'pending';

export interface AgentProfile {
  agent_id: string;

  // Professional Bio
  bio: string | null;
  headshot_url: string | null;
  phone: string | null;

  // Licensing (primary)
  license_type: LicenseType | null;
  license_number: string | null;
  license_state: string | null;
  license_expiration: string | null;
  license_status: LicenseStatus;

  // Continuing Education
  ce_hours_completed: number;
  ce_hours_required: number;
  ce_renewal_deadline: string | null;

  // E&O Insurance
  eo_carrier: string | null;
  eo_policy_number: string | null;
  eo_expiration: string | null;
  eo_coverage_amount: string | null;

  // Professional Designations
  designations: string[];

  // MLS Information
  mls_id: string | null;
  mls_board: string | null;

  // NAR/Association
  nar_member: boolean;
  local_association: string | null;

  created_at: string;
  updated_at: string;
}

export type AgentProfileInsert = Omit<AgentProfile, 'created_at' | 'updated_at'>;
export type AgentProfileUpdate = Partial<Omit<AgentProfile, 'agent_id' | 'created_at' | 'updated_at'>>;

export interface AgentLicense {
  id: string;
  agent_id: string;
  license_state: string;
  license_number: string;
  license_type: LicenseType | null;
  license_expiration: string | null;
  license_status: LicenseStatus;
  is_primary: boolean;
  created_at: string;
}

export type AgentLicenseInsert = Omit<AgentLicense, 'id' | 'created_at'>;

export interface ComplianceStatus {
  agent_id: string;
  agent_name: string;
  license_ok: boolean;
  eo_ok: boolean;
  ce_ok: boolean;
  issues: string[];
}
