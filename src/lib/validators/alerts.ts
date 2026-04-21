import { z } from 'zod';

export const alertTypeSchema = z.enum(['hot_lead', 'stale_lead', 'score_spike', 'unassigned_hot']);

export const alertFilterSchema = z.object({
  alert_type: alertTypeSchema.optional(),
  status: z.enum(['pending', 'sent', 'failed', 'dismissed']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const alertDismissSchema = z.object({
  status: z.literal('dismissed'),
});

export const alertPreferencesUpdateSchema = z.object({
  email_enabled: z.boolean().optional(),
  slack_enabled: z.boolean().optional(),
  slack_webhook_url: z.string().url().nullable().optional(),
  alert_types: z.array(alertTypeSchema).optional(),
});

export type AlertFilterInput = z.infer<typeof alertFilterSchema>;
export type AlertPreferencesUpdateInput = z.infer<typeof alertPreferencesUpdateSchema>;
