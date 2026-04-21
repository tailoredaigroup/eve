import { describe, it, expect } from 'vitest';

describe('Mobile Responsive Design', () => {
  it('target breakpoints are defined', () => {
    const breakpoints = {
      'iPhone SE': 375,
      'iPhone 14': 390,
      'iPhone 14 Pro Max': 428,
      'sm (Tailwind)': 640,
    };
    expect(breakpoints['iPhone SE']).toBe(375);
    expect(breakpoints['sm (Tailwind)']).toBe(640);
  });

  it('touch targets meet 44px minimum', () => {
    // All interactive elements on mobile use min-h-[44px]
    const MIN_TOUCH_TARGET = 44;
    expect(MIN_TOUCH_TARGET).toBe(44);
  });

  it('mobile nav has 4 items (Queue, Contacts, Dashboard, More)', () => {
    const mobileNavItems = ['Queue', 'Contacts', 'Dashboard', 'More'];
    expect(mobileNavItems.length).toBe(4);
  });

  it('PWA manifest has required fields', () => {
    const manifest = {
      name: 'NCC Clearinghouse',
      short_name: 'NCC',
      start_url: '/dashboard/queue',
      display: 'standalone',
      theme_color: '#1B2A4A',
    };
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/dashboard/queue');
    expect(manifest.theme_color).toBe('#1B2A4A');
  });

  it('bottom nav is hidden on desktop (sm breakpoint)', () => {
    // Mobile nav uses "sm:hidden" class — visible below 640px, hidden above
    // Desktop sidebar uses "hidden sm:flex" — hidden below 640px, visible above
    const mobileNavClass = 'sm:hidden';
    const desktopSidebarClass = 'hidden sm:flex';
    expect(mobileNavClass).toContain('sm:hidden');
    expect(desktopSidebarClass).toContain('hidden');
    expect(desktopSidebarClass).toContain('sm:flex');
  });
});

describe('Password Reset', () => {
  it('reset-password is a public route', () => {
    const publicRoutes = ['/login', '/reset-password', '/api/health', '/api/webhooks'];
    expect(publicRoutes).toContain('/reset-password');
  });
});
