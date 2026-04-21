import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  searchSessions,
  saveNatMessage,
  detectRecallPhrase,
  formatSearchContext,
  type SearchResult,
} from '@/lib/search/session-search';
import { isFeatureEnabled } from '@/lib/feature-flags';

// Mock Supabase
const mockRpc = vi.fn();
const mockInsert = vi.fn();

vi.mock('@/lib/db/supabase-client', () => ({
  createServiceClient: () => ({
    rpc: mockRpc,
    from: () => ({
      insert: mockInsert,
    }),
  }),
}));

describe('Session Search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  // --- searchSessions ---

  describe('searchSessions', () => {
    it('calls RPC with correct params and returns mapped results', async () => {
      mockRpc.mockResolvedValue({
        data: [
          {
            message_id: 'msg-1',
            content: 'We discussed the hot lead John Smith',
            contact_name: 'John Smith',
            created_at: '2026-04-01T10:00:00Z',
            rank: 0.85,
          },
        ],
        error: null,
      });

      const results = await searchSessions('hot lead', 'agent-1', 10);

      expect(mockRpc).toHaveBeenCalledWith('search_nat_sessions', {
        query: 'hot lead',
        p_user_id: 'agent-1',
        limit_count: 10,
      });
      expect(results).toHaveLength(1);
      expect(results[0].messageId).toBe('msg-1');
      expect(results[0].content).toContain('hot lead');
      expect(results[0].contactName).toBe('John Smith');
      expect(results[0].rank).toBe(0.85);
    });

    it('returns empty array on RPC error', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockRpc.mockResolvedValue({ data: null, error: { message: 'connection failed' } });

      const results = await searchSessions('test', 'agent-1');
      expect(results).toEqual([]);

      consoleError.mockRestore();
    });

    it('returns empty array when no results found', async () => {
      mockRpc.mockResolvedValue({ data: [], error: null });

      const results = await searchSessions('nonexistent topic', 'agent-1');
      expect(results).toEqual([]);
    });
  });

  // --- saveNatMessage ---

  describe('saveNatMessage', () => {
    it('inserts message with correct fields', async () => {
      mockInsert.mockResolvedValue({ error: null });

      await saveNatMessage('user-1', 'user', 'who are my hot leads?', 'John Smith', { source: 'chat' });

      expect(mockInsert).toHaveBeenCalledWith({
        user_id: 'user-1',
        role: 'user',
        content: 'who are my hot leads?',
        contact_name: 'John Smith',
        metadata: { source: 'chat' },
      });
    });

    it('handles insert error without throwing', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockInsert.mockResolvedValue({ error: { message: 'insert failed' } });

      await expect(saveNatMessage('user-1', 'assistant', 'response text')).resolves.not.toThrow();
      consoleError.mockRestore();
    });

    it('defaults contact_name to null and metadata to empty object', async () => {
      mockInsert.mockResolvedValue({ error: null });

      await saveNatMessage('user-1', 'user', 'test message');

      expect(mockInsert).toHaveBeenCalledWith({
        user_id: 'user-1',
        role: 'user',
        content: 'test message',
        contact_name: null,
        metadata: {},
      });
    });
  });

  // --- detectRecallPhrase ---

  describe('detectRecallPhrase', () => {
    it('detects "did we" pattern', () => {
      const result = detectRecallPhrase('did we talk about John Smith?');
      expect(result).toBeTruthy();
      expect(result).toContain('John Smith');
    });

    it('detects "last time" pattern', () => {
      const result = detectRecallPhrase('what happened last time with that hot lead?');
      expect(result).toBeTruthy();
    });

    it('detects "previously" pattern', () => {
      const result = detectRecallPhrase('previously we discussed the Fello integration');
      expect(result).toBeTruthy();
      expect(result).toContain('Fello integration');
    });

    it('detects "remember when" pattern', () => {
      const result = detectRecallPhrase('remember when we set up the alert system?');
      expect(result).toBeTruthy();
    });

    it('detects "have we discussed" pattern', () => {
      const result = detectRecallPhrase('have we discussed lead scoring changes?');
      expect(result).toBeTruthy();
      expect(result).toContain('lead scoring changes');
    });

    it('detects "what did we say about" pattern', () => {
      const result = detectRecallPhrase('what did we say about the pipeline value?');
      expect(result).toBeTruthy();
      expect(result).toContain('pipeline value');
    });

    it('returns null for non-recall messages', () => {
      expect(detectRecallPhrase('show me all hot leads')).toBeNull();
      expect(detectRecallPhrase('how many contacts do we have?')).toBeNull();
      expect(detectRecallPhrase('assign this to Dakota')).toBeNull();
    });

    it('returns null for recall phrase with too-short remaining text', () => {
      // "did we" leaves very short residual
      const result = detectRecallPhrase('did we?');
      expect(result).toBeNull();
    });
  });

  // --- formatSearchContext ---

  describe('formatSearchContext', () => {
    it('formats search results into context string', () => {
      const results: SearchResult[] = [
        {
          messageId: 'msg-1',
          content: 'John Smith is a hot lead with score 85',
          contactName: 'John Smith',
          timestamp: '2026-04-01T10:00:00Z',
          rank: 0.9,
        },
        {
          messageId: 'msg-2',
          content: 'We should follow up with John next week',
          contactName: null,
          timestamp: '2026-03-28T14:00:00Z',
          rank: 0.7,
        },
      ];

      const context = formatSearchContext(results, 'John Smith');

      expect(context).toContain('Previous conversations about "John Smith"');
      expect(context).toContain('John Smith is a hot lead');
      expect(context).toContain('(re: John Smith)');
      expect(context).toContain('follow up with John');
    });

    it('returns empty string for no results', () => {
      expect(formatSearchContext([], 'anything')).toBe('');
    });

    it('truncates long content with ellipsis', () => {
      const longContent = 'x'.repeat(300);
      const results: SearchResult[] = [
        {
          messageId: 'msg-1',
          content: longContent,
          contactName: null,
          timestamp: '2026-04-01T10:00:00Z',
          rank: 0.5,
        },
      ];

      const context = formatSearchContext(results, 'test');
      expect(context).toContain('...');
      // The snippet should be truncated to 200 chars + "..."
      expect(context.length).toBeLessThan(longContent.length + 100);
    });

    it('limits to 5 results', () => {
      const results: SearchResult[] = Array.from({ length: 10 }, (_, i) => ({
        messageId: `msg-${i}`,
        content: `Result number ${i}`,
        contactName: null,
        timestamp: '2026-04-01T10:00:00Z',
        rank: 0.5,
      }));

      const context = formatSearchContext(results, 'test');
      // Count bullet points (lines starting with "- ")
      const bulletCount = (context.match(/^- /gm) ?? []).length;
      expect(bulletCount).toBe(5);
    });
  });

  // --- Feature Flag ---

  describe('Feature Flag', () => {
    it('session_search is enabled by default', () => {
      expect(isFeatureEnabled('session_search')).toBe(true);
    });

    it('can be disabled via environment variable', () => {
      vi.stubEnv('FEATURE_FLAG_SESSION_SEARCH', 'false');
      expect(isFeatureEnabled('session_search')).toBe(false);
    });
  });
});
