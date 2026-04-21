import { z } from 'zod';

export const contextNoteEntityTypeSchema = z.enum(['contact', 'agent']);

export const contextNoteCreateSchema = z.object({
  entity_type: contextNoteEntityTypeSchema,
  entity_id: z.string().uuid(),
  note: z.string().min(1, 'Note cannot be empty').max(5000),
  expires_at: z.string().datetime().nullable().optional(),
});

export const contextNoteUpdateSchema = z.object({
  note: z.string().min(1).max(5000).optional(),
  is_active: z.boolean().optional(),
  expires_at: z.string().datetime().nullable().optional(),
});

export type ContextNoteCreateInput = z.infer<typeof contextNoteCreateSchema>;
export type ContextNoteUpdateInput = z.infer<typeof contextNoteUpdateSchema>;
