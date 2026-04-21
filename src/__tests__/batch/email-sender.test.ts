import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Email sender tests — mock Resend, verify send flow.
 */

const mockSend = vi.fn();

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: mockSend };
  },
}));

process.env.RESEND_API_KEY = 'test-key';

import { sendEmail } from '@/lib/services/email-sender';

beforeEach(() => {
  mockSend.mockReset();
});

describe('Email Sender', () => {
  it('sends email and returns success with messageId', async () => {
    mockSend.mockResolvedValue({
      data: { id: 'mock-resend-id-123' },
      error: null,
    });

    const result = await sendEmail(
      'test@example.com',
      'Test Subject',
      '<p>Hello</p>'
    );
    expect(result.success).toBe(true);
    expect(result.messageId).toBe('mock-resend-id-123');
    expect(mockSend).toHaveBeenCalledOnce();
  });

  it('includes replyTo when provided', async () => {
    mockSend.mockResolvedValue({ data: { id: 'id-2' }, error: null });

    const result = await sendEmail(
      'test@example.com',
      'Test Subject',
      '<p>Hello</p>',
      { replyTo: 'agent@ncc.com' }
    );
    expect(result.success).toBe(true);
    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({ replyTo: 'agent@ncc.com' })
    );
  });

  it('returns error when Resend returns error', async () => {
    mockSend.mockResolvedValue({
      data: null,
      error: { message: 'Invalid API key' },
    });

    const result = await sendEmail('test@example.com', 'Test', '<p>Hi</p>');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Invalid API key');
  });

  it('returns error when Resend throws', async () => {
    mockSend.mockRejectedValue(new Error('Network timeout'));

    const result = await sendEmail('test@example.com', 'Test', '<p>Hi</p>');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Network timeout');
  });
});
