import { z } from 'zod';

export const agentRoleSchema = z.enum(['admin', 'coordinator', 'agent']);

export const agentInsertSchema = z.object({
  auth_user_id: z.string().nullable().optional(),
  first_name: z.string().min(1, 'First name is required').max(100),
  last_name: z.string().min(1, 'Last name is required').max(100),
  email: z.string().email('Valid email is required'),
  phone: z.string().max(20).nullable().optional(),
  fello_user_id: z.string().nullable().optional(),
  fub_user_id: z.string().nullable().optional(),
  role: agentRoleSchema.default('agent'),
  is_active: z.boolean().default(true),
  is_realtor: z.boolean().default(true),
  round_robin_weight: z.number().int().min(1).max(10).default(1),
});

export const agentUpdateSchema = agentInsertSchema.partial();

export type AgentInsertInput = z.infer<typeof agentInsertSchema>;
export type AgentUpdateInput = z.infer<typeof agentUpdateSchema>;
