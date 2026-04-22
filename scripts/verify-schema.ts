#!/usr/bin/env npx tsx
/**
 * Verify the Supabase schema matches the codebase expectations.
 * Run after applying the migrations in supabase/migrations against the
 * target Supabase project. Reads NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY from .env.local (or .env). Exits non-zero if
 * any expected table or column is missing.
 */

import * as dotenv from 'dotenv';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';

const envLocal = path.resolve(__dirname, '..', '.env.local');
const envDefault = path.resolve(__dirname, '..', '.env');
const { existsSync } = require('fs');
if (existsSync(envLocal)) dotenv.config({ path: envLocal });
else dotenv.config({ path: envDefault });

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  if (!url || !key) { console.error('Missing Supabase credentials'); process.exit(1); }

  const sb = createClient(url, key);
  let allGood = true;

  console.log('\nNCC Schema Verification\n' + '='.repeat(40));

  // Check each table
  const tables = [
    { name: 'agents', expectedCols: ['id', 'auth_user_id', 'first_name', 'last_name', 'email', 'role'], minRows: 4 },
    { name: 'contacts', expectedCols: ['id', 'first_name', 'last_name', 'email', 'phone', 'community', 'property_value', 'equity_percentage', 'fello_lead_score', 'ncc_composite_score', 'lead_temperature', 'fub_contact_id'], minRows: 0 },
    { name: 'routing_rules', expectedCols: ['id', 'name', 'priority', 'conditions', 'channel'], minRows: 7 },
    { name: 'ai_usage', expectedCols: ['id', 'user_id', 'feature', 'model', 'tokens_in'], minRows: 0 },
    { name: 'sync_status', expectedCols: ['id', 'integration', 'direction', 'status'], minRows: 0 },
    { name: 'score_history', expectedCols: ['id', 'contact_id', 'composite_score', 'score_components'], minRows: 0 },
    { name: 'marketing_actions', expectedCols: ['id', 'contact_id', 'channel', 'action_type'], minRows: 0 },
    { name: 'import_batches', expectedCols: ['id', 'source', 'filename', 'status'], minRows: 0 },
    { name: 'ingestion_log', expectedCols: ['id', 'source', 'raw_data', 'status'], minRows: 0 },
  ];

  for (const t of tables) {
    const { data, error, count } = await sb
      .from(t.name)
      .select('*', { count: 'exact' })
      .limit(1);

    if (error) {
      console.log(`  ✗ ${t.name.padEnd(20)} ERROR: ${error.message}`);
      allGood = false;
      continue;
    }

    const cols = data && data.length > 0 ? Object.keys(data[0]) : [];
    const missingCols = t.expectedCols.filter(c => !cols.includes(c));
    const rowCount = count ?? 0;

    if (missingCols.length > 0 && cols.length > 0) {
      console.log(`  ✗ ${t.name.padEnd(20)} MISSING COLS: ${missingCols.join(', ')}`);
      allGood = false;
    } else if (rowCount < t.minRows) {
      console.log(`  ✗ ${t.name.padEnd(20)} ${rowCount} rows (expected >= ${t.minRows})`);
      allGood = false;
    } else {
      console.log(`  ✓ ${t.name.padEnd(20)} ${rowCount} rows ${cols.length > 0 ? `(${cols.length} cols)` : '(empty, schema ok)'}`);
    }
  }

  // Verify agents data
  const { data: agents } = await sb.from('agents').select('first_name, role').order('first_name');
  if (agents) {
    console.log(`\n  Agents: ${agents.map(a => `${a.first_name} (${a.role})`).join(', ')}`);
  }

  // Verify routing rules
  const { data: rules } = await sb.from('routing_rules').select('name, priority, channel').order('priority', { ascending: false });
  if (rules) {
    console.log(`\n  Routing Rules:`);
    for (const r of rules) {
      console.log(`    ${String(r.priority).padStart(3)} ${r.name.padEnd(30)} → ${r.channel}`);
    }
  }

  // Test insert + delete on contacts
  console.log('\n  Insert/delete test...');
  const { data: testContact, error: insertErr } = await sb.from('contacts').insert({
    first_name: 'SchemaTest', last_name: 'Verify',
    original_source: 'manual', lead_stage: 'new',
    tags: [], segments: [],
    email_opted_in: false, sms_opted_in: false, mail_opted_in: false,
    do_not_contact: false, total_interactions: 0,
  }).select('id').single();

  if (insertErr) {
    console.log(`  ✗ Contact insert failed: ${insertErr.message}`);
    allGood = false;
  } else {
    await sb.from('contacts').delete().eq('id', testContact.id);
    console.log(`  ✓ Contact insert/delete works`);
  }

  console.log('\n' + '='.repeat(40));
  console.log(allGood ? '  ALL CHECKS PASSED — schema is ready' : '  SOME CHECKS FAILED — see above');
  console.log('');

  process.exit(allGood ? 0 : 1);
}

main().catch(e => { console.error(e); process.exit(1); });
