import { describe, it, expect } from 'vitest';
import { agentInsertSchema, agentUpdateSchema } from '@/lib/validators/agents';

describe('agentInsertSchema', () => {
  it('validates a minimal agent', () => {
    const result = agentInsertSchema.safeParse({
      first_name: 'Maria',
      last_name: 'Testman',
      email: 'sample@example.com',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.role).toBe('agent');
      expect(result.data.is_active).toBe(true);
      expect(result.data.round_robin_weight).toBe(1);
    }
  });

  it('validates an admin agent with all fields', () => {
    const result = agentInsertSchema.safeParse({
      auth_user_id: 'user_123',
      first_name: 'Maria',
      last_name: 'Testman',
      email: 'sample@example.com',
      phone: '843-555-0100',
      fello_user_id: 'fello_maria',
      fub_user_id: 'fub_maria',
      role: 'admin',
      is_active: true,
      round_robin_weight: 2,
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing email', () => {
    const result = agentInsertSchema.safeParse({
      first_name: 'Maria',
      last_name: 'Testman',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid email format', () => {
    const result = agentInsertSchema.safeParse({
      first_name: 'Maria',
      last_name: 'Testman',
      email: 'not-email',
    });
    expect(result.success).toBe(false);
  });

  it('rejects invalid role', () => {
    const result = agentInsertSchema.safeParse({
      first_name: 'Maria',
      last_name: 'Testman',
      email: 'maria@ncc.com',
      role: 'superadmin',
    });
    expect(result.success).toBe(false);
  });

  it('rejects round_robin_weight over 10', () => {
    const result = agentInsertSchema.safeParse({
      first_name: 'Maria',
      last_name: 'Testman',
      email: 'maria@ncc.com',
      round_robin_weight: 15,
    });
    expect(result.success).toBe(false);
  });
});

describe('agentUpdateSchema', () => {
  it('allows partial update', () => {
    const result = agentUpdateSchema.safeParse({
      is_active: false,
    });
    expect(result.success).toBe(true);
  });

  it('allows empty update', () => {
    const result = agentUpdateSchema.safeParse({});
    expect(result.success).toBe(true);
  });
});
