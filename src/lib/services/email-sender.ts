/**
 * Email Sender via Resend
 */

import { Resend } from 'resend';

export interface SendResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

function getClient(): Resend {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('Missing RESEND_API_KEY');
  return new Resend(key);
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  options: { from?: string; replyTo?: string } = {}
): Promise<SendResult> {
  try {
    const resend = getClient();
    const fromAddress = options.from ?? process.env.RESEND_FROM_ADDRESS ?? 'NCC Clearinghouse <noreply@newcoastcollective.com>';

    const { data, error } = await resend.emails.send({
      from: fromAddress,
      to,
      subject,
      html,
      ...(options.replyTo ? { replyTo: options.replyTo } : {}),
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true, messageId: data?.id };
  } catch (err) {
    return { success: false, error: (err as Error).message };
  }
}
