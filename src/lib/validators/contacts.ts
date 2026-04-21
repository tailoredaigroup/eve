import { z } from 'zod';

// Shared enums as Zod schemas
export const emailStatusSchema = z.enum(['valid', 'invalid', 'unknown', 'bounced']);
export const phoneStatusSchema = z.enum(['valid', 'dnc', 'invalid', 'unknown']);
export const propensityScoreSchema = z.enum(['high', 'medium', 'low']);
export const leadTemperatureSchema = z.enum(['hot', 'warm', 'cool', 'cold', 'dead']);
export const leadStageSchema = z.enum([
  'new', 'contacted', 'engaged', 'qualified',
  'appointment_set', 'listing_signed', 'under_contract',
  'closed', 'lost', 'nurture',
]);
export const contactSourceSchema = z.enum([
  'fello', 'fub', 'website', 'facebook', 'zillow',
  'realtor_com', 'open_house', 'manual',
]);
export const marketingChannelSchema = z.enum([
  'email', 'postcard', 'facebook_ad', 'google_ad',
  'sms', 'ringless_voicemail', 'phone_call',
]);

// Contact creation schema (for API validation)
export const contactInsertSchema = z.object({
  first_name: z.string().min(1, 'First name is required').max(100),
  last_name: z.string().min(1, 'Last name is required').max(100),
  email: z.string().email().nullable().optional(),
  email_status: emailStatusSchema.nullable().optional(),
  phone: z.string().max(20).nullable().optional(),
  phone_status: phoneStatusSchema.nullable().optional(),
  phone_secondary: z.string().max(20).nullable().optional(),

  street_address: z.string().max(200).nullable().optional(),
  city: z.string().max(100).nullable().optional(),
  state: z.string().max(2).default('SC'),
  zip: z.string().max(10).nullable().optional(),
  county: z.string().max(100).nullable().optional(),
  community: z.string().max(100).nullable().optional(),

  property_value: z.number().positive().nullable().optional(),
  equity_amount: z.number().nullable().optional(),
  equity_percentage: z.number().min(0).max(100).nullable().optional(),
  mortgage_balance: z.number().nullable().optional(),
  ltv_ratio: z.number().min(0).max(200).nullable().optional(),
  years_owned: z.number().min(0).nullable().optional(),
  last_sold_date: z.string().nullable().optional(),
  last_sold_price: z.number().positive().nullable().optional(),

  fello_lead_score: z.number().int().min(0).max(100).nullable().optional(),
  fello_propensity_score: propensityScoreSchema.nullable().optional(),

  assigned_agent_id: z.string().uuid().nullable().optional(),
  lead_stage: leadStageSchema.default('new'),

  tags: z.array(z.string()).default([]),
  segments: z.array(z.string()).default([]),

  original_source: contactSourceSchema,
  source_detail: z.string().max(200).nullable().optional(),
  original_source_date: z.string().nullable().optional(),

  email_opted_in: z.boolean().default(true),
  sms_opted_in: z.boolean().default(false),
  mail_opted_in: z.boolean().default(true),
  do_not_contact: z.boolean().default(false),

  fello_contact_id: z.string().nullable().optional(),
  fub_contact_id: z.string().nullable().optional(),

  // Engagement (writable via PATCH for agent-initiated updates)
  last_agent_contact: z.string().nullable().optional(),
  total_interactions: z.number().int().min(0).optional(),
});

// Contact update schema (all fields optional)
export const contactUpdateSchema = contactInsertSchema.partial().omit({
  original_source: true,
});

// Contact filter schema (for list/search API)
export const contactFilterSchema = z.object({
  search: z.string().optional(),
  lead_temperature: leadTemperatureSchema.optional(),
  lead_stage: leadStageSchema.optional(),
  original_source: contactSourceSchema.optional(),
  assigned_agent_id: z.union([z.string().uuid(), z.literal('unassigned')]).optional(),
  community: z.string().optional(),
  tags: z.array(z.string()).optional(),
  min_score: z.number().int().min(0).max(100).optional(),
  max_score: z.number().int().min(0).max(100).optional(),
  page: z.number().int().min(1).default(1),
  per_page: z.number().int().min(1).max(1000).default(25),
  sort_by: z.string().default('ncc_composite_score'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type ContactInsertInput = z.infer<typeof contactInsertSchema>;
export type ContactUpdateInput = z.infer<typeof contactUpdateSchema>;
export type ContactFilterInput = z.infer<typeof contactFilterSchema>;
