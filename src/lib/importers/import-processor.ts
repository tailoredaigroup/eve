/**
 * Import Processor
 *
 * Orchestrates the full import pipeline:
 * 1. Validate file
 * 2. Parse CSV (auto-detect or manual mapping)
 * 3. Create import batch
 * 4. For each row: dedup check → create or merge → log to ingestion_log
 * 5. Update batch progress
 */

import { createServiceClient } from '@/lib/db/supabase-client';
import { contactInsertSchema } from '@/lib/validators/contacts';
import type { ContactSource, ContactInsert } from '@/types';
import { parseCsvText } from './csv-parser';
import { isFelloExport, parseFelloCsv } from './fello-parser';
import { isFubExport, parseFubCsv } from './fub-parser';
import { isOpenHouseExport, parseOpenHouseCsv } from './open-house-parser';
import { parseGenericCsv } from './generic-parser';
import { findDuplicate } from './dedup-engine';
import { scoreBatch } from '@/lib/scoring/score-service';
import { routeBatch } from '@/lib/routing/routing-service';
import type { ColumnMapping, ImportParseResult, ParsedContactRow } from './types';

export interface ImportOptions {
  source?: ContactSource;
  mappings?: ColumnMapping[];
  agentId?: string;
}

export interface ImportResult {
  batchId: string;
  total: number;
  created: number;
  matched: number;
  failed: number;
  duplicates: number;
  errors: Array<{ row: number; error: string }>;
  routing?: {
    totalActions: number;
    byChannel: Record<string, number>;
  };
}

export interface BatchResult {
  created: number;
  matched: number;
  failed: number;
  duplicates: number;
  errors: Array<{ row: number; error: string }>;
}

/**
 * Auto-detect the CSV format from headers.
 * Check FUB before Fello because FUB has more generic headers that could
 * false-positive on Fello's broad matching (both have "First Name", "Tags", etc).
 */
export function detectCsvFormat(csvText: string): {
  format: 'fello' | 'fub' | 'open_house' | 'generic';
  headers: string[];
} {
  const { headers } = parseCsvText(csvText);

  // Check FUB first: its signature headers ("Date Added", "Assigned To", "Email 1")
  // are distinct from Fello's ("Contact First Name", "System Source")
  if (isFubExport(headers)) {
    return { format: 'fub', headers };
  }
  if (isFelloExport(headers)) {
    return { format: 'fello', headers };
  }
  if (isOpenHouseExport(headers)) {
    return { format: 'open_house', headers };
  }
  return { format: 'generic', headers };
}

/**
 * Parse CSV text into structured rows using the appropriate parser.
 */
export function parseCsv(
  csvText: string,
  options: ImportOptions = {}
): ImportParseResult {
  // If the user provided explicit column mappings, always use them
  if (options.mappings && options.mappings.some((m) => m.contactField)) {
    return parseGenericCsv(csvText, options.mappings, options.source ?? 'manual');
  }

  if (options.source === 'fello' || (!options.source && !options.mappings)) {
    const { headers } = parseCsvText(csvText);
    if (isFubExport(headers)) {
      return parseFubCsv(csvText);
    }
    if (isFelloExport(headers)) {
      return parseFelloCsv(csvText);
    }
  }

  if (options.source === 'fub') {
    return parseFubCsv(csvText);
  }

  if (options.source === 'open_house') {
    return parseOpenHouseCsv(csvText);
  }

  // Auto-detect
  const { format } = detectCsvFormat(csvText);
  if (format === 'fub') return parseFubCsv(csvText);
  if (format === 'fello') return parseFelloCsv(csvText);
  if (format === 'open_house') return parseOpenHouseCsv(csvText);

  // Fallback: return empty generic result (user needs to provide mappings)
  return {
    source: 'manual',
    sourceDetail: 'generic_csv_import',
    rows: [],
    totalRows: 0,
    successCount: 0,
    errorCount: 0,
    detectedMapping: [],
  };
}

/**
 * Create an import batch record. Returns the batchId for subsequent batch calls.
 */
export async function createImportBatch(
  filename: string,
  source: ContactSource,
  totalRecords: number,
  agentId?: string
): Promise<string> {
  const supabase = createServiceClient();

  const { data: batch, error: batchError } = await supabase
    .from('import_batches')
    .insert({
      source,
      filename,
      total_records: totalRecords,
      status: 'processing',
      uploaded_by: agentId ?? null,
    })
    .select()
    .single();

  if (batchError || !batch) {
    throw new Error(`Failed to create import batch: ${batchError?.message}`);
  }

  return batch.id as string;
}

/**
 * Process a batch of pre-parsed rows against an existing import batch.
 * Called repeatedly by the frontend with chunks of ~100 rows.
 */
export async function processImportBatch(
  batchId: string,
  source: ContactSource,
  rows: Array<{ data: ParsedContactRow | null; rawRow: Record<string, string>; error?: string }>,
  rowOffset: number
): Promise<BatchResult> {
  const supabase = createServiceClient();

  // Build agent name->ID lookup (cached for entire batch)
  const agentLookup = await buildAgentLookup(supabase);

  const result: BatchResult = {
    created: 0,
    matched: 0,
    failed: 0,
    duplicates: 0,
    errors: [],
  };

  const contactIdsToScore: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNum = rowOffset + i + 1;

    if (!row.data) {
      await logIngestion(supabase, batchId, source, row.rawRow, 'failed', null, row.error ?? 'Parse error');
      result.failed++;
      result.errors.push({ row: rowNum, error: row.error ?? 'Parse error' });
      continue;
    }

    try {
      await processRowInternal(supabase, batchId, source, row.data, row.rawRow, result, contactIdsToScore, rowNum, agentLookup);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      await logIngestion(supabase, batchId, source, row.rawRow, 'failed', null, msg);
      result.failed++;
      result.errors.push({ row: rowNum, error: msg });
    }
  }

  // Score contacts created/merged in this batch
  if (contactIdsToScore.length > 0) {
    try {
      await scoreBatch(contactIdsToScore);
    } catch {
      // Scoring failure shouldn't fail the batch
    }

    try {
      await routeBatch(contactIdsToScore);
    } catch {
      // Routing failure shouldn't fail the batch
    }
  }

  // Update batch progress (read-then-write since batches run sequentially)
  const processed = result.created + result.matched + result.failed + result.duplicates;
  const { data: current } = await supabase
    .from('import_batches')
    .select('processed, created, matched, failed, duplicates')
    .eq('id', batchId)
    .single();

  if (current) {
    await supabase
      .from('import_batches')
      .update({
        processed: (current.processed ?? 0) + processed,
        created: (current.created ?? 0) + result.created,
        matched: (current.matched ?? 0) + result.matched,
        failed: (current.failed ?? 0) + result.failed,
        duplicates: (current.duplicates ?? 0) + result.duplicates,
      })
      .eq('id', batchId);
  }

  return result;
}

/**
 * Mark an import batch as complete.
 */
export async function completeImportBatch(
  batchId: string,
  totals: { total: number; created: number; matched: number; failed: number; duplicates: number }
): Promise<void> {
  const supabase = createServiceClient();

  await supabase
    .from('import_batches')
    .update({
      status: 'complete',
      processed: totals.total,
      created: totals.created,
      matched: totals.matched,
      failed: totals.failed,
      duplicates: totals.duplicates,
      completed_at: new Date().toISOString(),
    })
    .eq('id', batchId);
}

/**
 * Process a full import in one shot (legacy, for small files).
 * Kept for backwards compatibility but frontend should use batched flow.
 */
export async function processImport(
  csvText: string,
  filename: string,
  options: ImportOptions = {}
): Promise<ImportResult> {
  const parseResult = parseCsv(csvText, options);

  const batchId = await createImportBatch(
    filename,
    parseResult.source,
    parseResult.totalRows,
    options.agentId
  );

  const rows = parseResult.rows.map((r) => ({
    data: r.success && r.data ? r.data : null,
    rawRow: r.rawRow,
    error: r.error,
  }));

  const batchResult = await processImportBatch(batchId, parseResult.source, rows, 0);

  await completeImportBatch(batchId, {
    total: parseResult.totalRows,
    ...batchResult,
  });

  return {
    batchId,
    total: parseResult.totalRows,
    ...batchResult,
  };
}

/**
 * Build a case-insensitive lookup map from agent full names to their UUIDs.
 * Only ~5 agents, so we fetch all once per batch.
 */
async function buildAgentLookup(
  supabase: ReturnType<typeof createServiceClient>
): Promise<Map<string, string>> {
  const lookup = new Map<string, string>();
  const { data: agents } = await supabase
    .from('agents')
    .select('id, first_name, last_name')
    .eq('is_active', true)
    .eq('is_realtor', true);

  if (agents) {
    for (const agent of agents) {
      const id = agent.id as string;
      const first = agent.first_name.toLowerCase().trim();
      const last = agent.last_name.toLowerCase().trim();
      // "First Last"
      lookup.set(`${first} ${last}`, id);
      // "Last, First" (common CSV variant)
      lookup.set(`${last}, ${first}`, id);
      // Last name only for partial matches
      lookup.set(last, id);
    }
  }

  return lookup;
}

/**
 * Resolve an agent name string to a UUID using the pre-built lookup.
 */
function resolveAgentId(
  agentName: string | undefined,
  lookup: Map<string, string>
): string | null {
  if (!agentName) return null;
  const normalized = agentName.toLowerCase().trim();
  return lookup.get(normalized) ?? null;
}

async function processRowInternal(
  supabase: ReturnType<typeof createServiceClient>,
  batchId: string,
  source: ContactSource,
  data: ParsedContactRow,
  rawRow: Record<string, string>,
  result: BatchResult,
  contactIdsToScore: string[],
  rowNum: number = -1,
  agentLookup: Map<string, string> = new Map()
): Promise<void> {
  // Check for duplicates
  const dedup = await findDuplicate(data);

  if (dedup.isDuplicate && dedup.existingContact && dedup.mergedData) {
    // If existing contact has no agent assigned, resolve from import data
    const mergeAgentId = resolveAgentId(data.assigned_agent_name, agentLookup);
    if (mergeAgentId && !dedup.existingContact.assigned_agent_id) {
      dedup.mergedData.assigned_agent_id = mergeAgentId;
    }

    // Merge into existing contact
    const hasUpdates = Object.keys(dedup.mergedData).length > 0;

    if (hasUpdates) {
      await supabase
        .from('contacts')
        .update(dedup.mergedData)
        .eq('id', dedup.existingContact.id);

      await logIngestion(
        supabase, batchId, source, rawRow, 'matched',
        dedup.existingContact.id,
        `Merged via ${dedup.matchType}`
      );
      contactIdsToScore.push(dedup.existingContact.id);
      result.matched++;
    } else {
      await logIngestion(
        supabase, batchId, source, rawRow, 'duplicate',
        dedup.existingContact.id,
        `Exact duplicate via ${dedup.matchType}, no new data`
      );
      result.duplicates++;
    }
    return;
  }

  // Resolve agent name to UUID
  const resolvedAgentId = resolveAgentId(data.assigned_agent_name, agentLookup);
  const tags = [...(data.tags ?? [])];

  // If agent name provided but couldn't be resolved, preserve it in tags
  if (data.assigned_agent_name && !resolvedAgentId) {
    tags.push(`unresolved-agent:${data.assigned_agent_name}`);
  }

  // Build the contact insert payload
  const contactPayload: Record<string, unknown> = {
    first_name: data.first_name,
    last_name: data.last_name,
    email: data.email?.toLowerCase() ?? null,
    phone: data.phone ?? null,
    phone_secondary: data.phone_secondary ?? null,
    street_address: data.street_address ?? null,
    city: data.city ?? null,
    state: data.state ?? 'SC',
    zip: data.zip ?? null,
    county: data.county ?? null,
    community: data.community ?? null,
    property_value: data.property_value ?? null,
    equity_amount: data.equity_amount ?? null,
    equity_percentage: data.equity_percentage ?? null,
    mortgage_balance: data.mortgage_balance ?? null,
    ltv_ratio: data.ltv_ratio ?? null,
    years_owned: data.years_owned ?? null,
    last_sold_date: data.last_sold_date ?? null,
    last_sold_price: data.last_sold_price ?? null,
    fello_lead_score: data.fello_lead_score ?? null,
    fello_propensity_score: data.fello_propensity_score ?? null,
    fello_contact_id: data.fello_contact_id ?? null,
    fub_contact_id: data.fub_contact_id ?? null,
    tags,
    assigned_agent_id: resolvedAgentId,
    original_source: source,
    source_detail: data.source_detail ?? null,
    original_source_date: new Date().toISOString(),
    lead_stage: 'new',
  };

  // Validate with Zod
  const validation = contactInsertSchema.safeParse(contactPayload);
  if (!validation.success) {
    const errMsg = validation.error.issues.map((i) => i.message).join('; ');
    await logIngestion(supabase, batchId, source, rawRow, 'failed', null, errMsg);
    result.failed++;
    result.errors.push({ row: rowNum, error: errMsg });
    return;
  }

  // Insert new contact
  const { data: newContact, error: insertError } = await supabase
    .from('contacts')
    .insert(validation.data as ContactInsert)
    .select('id')
    .single();

  if (insertError || !newContact) {
    const msg = insertError?.message ?? 'Failed to insert contact';
    await logIngestion(supabase, batchId, source, rawRow, 'failed', null, msg);
    result.failed++;
    result.errors.push({ row: rowNum, error: msg });
    return;
  }

  await logIngestion(supabase, batchId, source, rawRow, 'created', newContact.id as string);
  contactIdsToScore.push(newContact.id as string);
  result.created++;
}

async function logIngestion(
  supabase: ReturnType<typeof createServiceClient>,
  batchId: string,
  source: string,
  rawData: Record<string, string>,
  status: string,
  matchedContactId: string | null,
  errorMessage?: string
): Promise<void> {
  await supabase.from('ingestion_log').insert({
    source: `${source}_csv`,
    raw_data: rawData,
    status,
    matched_contact_id: matchedContactId,
    batch_id: batchId,
    error_message: errorMessage ?? null,
    processed_at: new Date().toISOString(),
  });
}
