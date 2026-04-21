/**
 * Hierarchical Context — Types
 */

export interface ContextLayer {
  name: string;
  content: string;
  charLimit: number;
  charUsed: number;
}

export interface ContextStack {
  layers: ContextLayer[];
  totalChars: number;
  totalBudget: number;
}

export const BROKERAGE_CHAR_LIMIT = 1500;
export const TEAM_CHAR_LIMIT = 1000;
export const AGENT_CHAR_LIMIT = 500;
export const TOTAL_CONTEXT_BUDGET = BROKERAGE_CHAR_LIMIT + TEAM_CHAR_LIMIT + AGENT_CHAR_LIMIT;
