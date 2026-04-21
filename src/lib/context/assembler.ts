/**
 * Hierarchical Context — Assembler
 *
 * Concatenates context layers respecting budgets.
 * Over-budget layers are truncated with a note.
 */

import type { ContextStack } from './types';

export function assembleContext(stack: ContextStack): string {
  const parts: string[] = [];

  for (const layer of stack.layers) {
    if (!layer.content || layer.content.length === 0) continue;

    let content = layer.content;
    if (content.length > layer.charLimit) {
      const overBy = content.length - layer.charLimit;
      content = content.slice(0, layer.charLimit) + `\n[truncated: over budget by ${overBy} chars]`;
    }

    parts.push(`[${layer.name.toUpperCase()}]\n${content}`);
  }

  return parts.join('\n\n');
}
