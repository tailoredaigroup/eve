/**
 * Personality Layer — Prompt Builder
 *
 * Builds a text block for injection into Nat's system prompt.
 * Max 1500 chars. Plain text only.
 */

import type { AgentPersonality } from './types';

const MAX_PERSONALITY_BLOCK_CHARS = 1500;

export function buildPersonalityBlock(personality: AgentPersonality): string {
  const lines: string[] = [];

  lines.push('PERSONALITY CONFIGURATION');

  if (personality.voiceDescription) {
    lines.push(`Voice: ${personality.voiceDescription}`);
  }

  if (personality.communicationStyle) {
    lines.push(`Style: ${personality.communicationStyle}`);
  }

  if (personality.forbiddenPatterns.length > 0) {
    lines.push(`Never use: ${personality.forbiddenPatterns.join(', ')}`);
  }

  if (personality.requiredPatterns.length > 0) {
    lines.push(`Always do: ${personality.requiredPatterns.join(', ')}`);
  }

  let block = lines.join('\n');

  if (block.length > MAX_PERSONALITY_BLOCK_CHARS) {
    block = block.slice(0, MAX_PERSONALITY_BLOCK_CHARS - 3) + '...';
  }

  return block;
}
