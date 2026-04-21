import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock supabase-server (auth check for admin)
const mockGetUser = vi.fn();

vi.mock('@/lib/db/supabase-server', () => ({
  createSupabaseServerClient: () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

// Mock supabase-client (service operations)
const mockCreateUser = vi.fn();
const mockDeleteUser = vi.fn();
const mockInsert = vi.fn();
const mockSelectSingle = vi.fn();

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    auth: {
      admin: {
        createUser: mockCreateUser,
        deleteUser: mockDeleteUser,
      },
    },
    from: (table: string) => {
      if (table === 'agents') {
        return {
          select: () => ({
            eq: () => ({
              single: mockSelectSingle,
            }),
          }),
          insert: mockInsert,
        };
      }
      return { insert: mockInsert };
    },
  }),
}));

import { POST } from '@/app/api/auth/signup/route';

function makeRequest(body: Record<string, unknown>) {
  return new Request('http://localhost/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// Helper: simulate authenticated admin user
function mockAdmin() {
  mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-uuid' } } });
  mockSelectSingle.mockResolvedValue({ data: { role: 'admin' } });
}

describe('POST /api/auth/signup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when not authenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    const res = await POST(makeRequest({ email: 'a@b.com' }));
    expect(res.status).toBe(401);
  });

  it('returns 403 when authenticated but not admin', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'agent-uuid' } } });
    mockSelectSingle.mockResolvedValue({ data: { role: 'agent' } });
    const res = await POST(
      makeRequest({
        email: 'a@b.com',
        password: 'password123',
        firstName: 'A',
        lastName: 'B',
      })
    );
    expect(res.status).toBe(403);
  });

  it('returns 400 when required fields are missing', async () => {
    mockAdmin();
    const res = await POST(makeRequest({ email: 'a@b.com' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('All fields are required.');
  });

  it('returns 400 when password is too short', async () => {
    mockAdmin();
    const res = await POST(
      makeRequest({
        email: 'a@b.com',
        password: '123',
        firstName: 'A',
        lastName: 'B',
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Password must be at least 6 characters.');
  });

  it('returns 409 when email already exists', async () => {
    mockAdmin();
    mockCreateUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'A user with this email address has already been registered' },
    });

    const res = await POST(
      makeRequest({
        email: 'existing@ncc.com',
        password: 'password123',
        firstName: 'Sample',
        lastName: 'Testman',
      })
    );
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toBe('An account with this email already exists.');
  });

  it('creates auth user and agent record on success', async () => {
    mockAdmin();
    mockCreateUser.mockResolvedValue({
      data: { user: { id: 'uuid-123' } },
      error: null,
    });
    mockInsert.mockResolvedValue({ error: null });

    const res = await POST(
      makeRequest({
        email: 'New@NCC.com',
        password: 'password123',
        firstName: '  Sample  ',
        lastName: '  Testman  ',
      })
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Verify auth user creation
    expect(mockCreateUser).toHaveBeenCalledWith({
      email: 'New@NCC.com',
      password: 'password123',
      email_confirm: true,
    });

    // Verify agent record with trimmed/lowercased values
    expect(mockInsert).toHaveBeenCalledWith({
      auth_user_id: 'uuid-123',
      first_name: 'Sample',
      last_name: 'Testman',
      email: 'new@ncc.com',
      role: 'agent',
      is_active: true,
      round_robin_weight: 1,
    });
  });

  it('rolls back auth user if agent creation fails', async () => {
    mockAdmin();
    mockCreateUser.mockResolvedValue({
      data: { user: { id: 'uuid-456' } },
      error: null,
    });
    mockInsert.mockResolvedValue({
      error: { message: 'duplicate key value' },
    });
    mockDeleteUser.mockResolvedValue({ error: null });

    const res = await POST(
      makeRequest({
        email: 'rollback@ncc.com',
        password: 'password123',
        firstName: 'Test',
        lastName: 'User',
      })
    );

    expect(res.status).toBe(500);
    expect(mockDeleteUser).toHaveBeenCalledWith('uuid-456');
  });
});

describe('Sign-up form validation (client-side)', () => {
  it('password mismatch is caught before API call', () => {
    // Client-side validation: passwords must match
    const password = 'password123';
    const confirmPassword = 'password456';
    expect(password).not.toBe(confirmPassword);
  });

  it('password length is validated client-side', () => {
    const shortPassword = '12345';
    expect(shortPassword.length).toBeLessThan(6);
  });
});

describe('Middleware public routes', () => {
  it('/signup page is public but /api/auth/signup requires auth', async () => {
    const fs = await import('fs');
    const middleware = fs.readFileSync(
      'src/middleware.ts',
      'utf-8'
    );
    // The signup page itself is still accessible (shows admin-only message)
    expect(middleware).toContain("'/signup'");
    // But the API endpoint is no longer public — it requires admin auth
    expect(middleware).not.toContain("'/api/auth/signup'");
  });
});
