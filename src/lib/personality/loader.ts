/**
 * Personality Layer — Loader
 *
 * Loads agent personality config with 60-second in-memory cache.
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { DEFAULT_PERSONALITY, type AgentPersonality } from './types';

interface CacheEntry {
  personality: AgentPersonality;
  expiresAt: number;
}

const CACHE_TTL_MS = 60_000; // 60 seconds
const cache = new Map<string, CacheEntry>();

export function getAgentPersonality(agentId: string): Promise<AgentPersonality> {
  // Check cache
  const cached = cache.get(agentId);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.personality);
  }

  return loadFromDb(agentId);
}

async function loadFromDb(agentId: string): Promise<AgentPersonality> {
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from('agent_personality')
    .select('*')
    .eq('agent_id', agentId)
    .single();

  if (error || !data) {
    // Return default personality
    const defaultPersonality: AgentPersonality = {
      id: 'default',
      agentId,
      ...DEFAULT_PERSONALITY,
    };
    cache.set(agentId, {
      personality: defaultPersonality,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
    return defaultPersonality;
  }

  const row = data as {
    id: string;
    agent_id: string;
    voice_description: string | null;
    communication_style: string | null;
    forbidden_patterns: string[];
    required_patterns: string[];
  };

  const personality: AgentPersonality = {
    id: row.id,
    agentId: row.agent_id,
    voiceDescription: row.voice_description,
    communicationStyle: row.communication_style,
    forbiddenPatterns: row.forbidden_patterns ?? [],
    requiredPatterns: row.required_patterns ?? [],
  };

  cache.set(agentId, {
    personality,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return personality;
}

/**
 * Clear cache for an agent (after personality update).
 */
export function invalidatePersonalityCache(agentId: string): void {
  cache.delete(agentId);
}

/**
 * Clear all cache (for testing).
 */
export function clearPersonalityCache(): void {
  cache.clear();
}
