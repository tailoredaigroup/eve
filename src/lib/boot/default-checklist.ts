/**
 * Boot Automation — Default Checklist
 *
 * Standard 4-step boot sequence for NCC agents.
 */

import type { BootChecklist } from './types';

export const DEFAULT_BOOT_CHECKLIST: BootChecklist = {
  steps: [
    {
      name: 'health_check',
      timeoutMs: 10000,
      required: true,
    },
    {
      name: 'overnight_alerts',
      timeoutMs: 15000,
      required: false,
    },
    {
      name: 'briefing_generation',
      timeoutMs: 30000,
      required: false,
    },
    {
      name: 'memory_status',
      timeoutMs: 10000,
      required: false,
    },
  ],
};
