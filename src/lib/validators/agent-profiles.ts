import { z } from 'zod';

const licenseTypeEnum = z.enum(['associate', 'broker', 'broker_in_charge', 'property_manager']);
const licenseStatusEnum = z.enum(['active', 'inactive', 'expired', 'pending']);

export const agentProfileUpdateSchema = z.object({
  // Agent name (updates agents table, not agent_profiles)
  first_name: z.string().min(1).max(100).optional(),
  last_name: z.string().min(1).max(100).optional(),

  // Professional Bio
  bio: z.string().max(500).nullable().optional(),
  headshot_url: z.string().url().nullable().optional(),
  phone: z.string().max(20).nullable().optional(),

  // Licensing (primary)
  license_type: licenseTypeEnum.nullable().optional(),
  license_number: z.string().max(50).nullable().optional(),
  license_state: z.string().max(2).nullable().optional(),
  license_expiration: z.string().nullable().optional(),
  license_status: licenseStatusEnum.optional(),

  // Continuing Education
  ce_hours_completed: z.coerce.number().min(0).max(999).optional(),
  ce_hours_required: z.coerce.number().min(0).max(999).optional(),
  ce_renewal_deadline: z.string().nullable().optional(),

  // E&O Insurance
  eo_carrier: z.string().max(100).nullable().optional(),
  eo_policy_number: z.string().max(50).nullable().optional(),
  eo_expiration: z.string().nullable().optional(),
  eo_coverage_amount: z.string().max(50).nullable().optional(),

  // Professional Designations
  designations: z.array(z.string().max(20)).max(20).optional(),

  // MLS Information
  mls_id: z.string().max(50).nullable().optional(),
  mls_board: z.string().max(100).nullable().optional(),

  // NAR/Association
  nar_member: z.boolean().optional(),
  local_association: z.string().max(100).nullable().optional(),
});

export type AgentProfileUpdateInput = z.infer<typeof agentProfileUpdateSchema>;

export const agentLicenseCreateSchema = z.object({
  license_state: z.string().min(2).max(2),
  license_number: z.string().min(1).max(50),
  license_type: licenseTypeEnum.nullable().optional(),
  license_expiration: z.string().nullable().optional(),
  license_status: licenseStatusEnum.optional(),
  is_primary: z.boolean().optional(),
});

export type AgentLicenseCreateInput = z.infer<typeof agentLicenseCreateSchema>;
