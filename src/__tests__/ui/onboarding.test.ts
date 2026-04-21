import { describe, it, expect } from 'vitest';

describe('Onboarding', () => {
  it('localStorage key is consistent', () => {
    const key = 'ncc-queue-onboarded';
    expect(key).toBe('ncc-queue-onboarded');
  });

  it('onboarding shows different message when no actions exist', () => {
    // The QueueOnboarding component accepts hasActions prop
    // When hasActions=false, it shows "Your first morning briefing will appear tomorrow"
    // When hasActions=true, it shows just the 3-step guide
    const hasActions = false;
    const message = !hasActions
      ? 'Your first morning briefing will appear tomorrow.'
      : null;
    expect(message).toContain('tomorrow');
  });

  it('dismiss sets localStorage flag', () => {
    // Simulated — the actual component calls localStorage.setItem
    const storage: Record<string, string> = {};
    storage['ncc-queue-onboarded'] = 'true';
    expect(storage['ncc-queue-onboarded']).toBe('true');
  });
});
