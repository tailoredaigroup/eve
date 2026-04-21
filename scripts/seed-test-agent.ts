/**
 * Seed a test agent account for non-admin QA testing.
 *
 * Creates:
 * - Supabase Auth user: test.agent@ncc.com / TestAgent123!
 * - Agent record: role 'agent', name 'Test Agent'
 *
 * Usage:
 *   npx tsx scripts/seed-test-agent.ts
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env or .env.local
 */

import { createClient } from '@supabase/supabase-js';
import { config } from 'dotenv';

// Load env from .env.local (Next.js convention), then .env
config({ path: '.env.local' });
config({ path: '.env' });

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const TEST_EMAIL = 'test.agent@ncc.com';
const TEST_PASSWORD = 'TestAgent123!';
const TEST_FIRST_NAME = 'Test';
const TEST_LAST_NAME = 'Agent';

async function main() {
  const supabase = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!);

  // Check if agent already exists
  const { data: existing } = await supabase
    .from('agents')
    .select('id, email')
    .eq('email', TEST_EMAIL)
    .single();

  if (existing) {
    console.log(`Test agent already exists (id: ${existing.id}). Skipping.`);
    return;
  }

  // Create auth user
  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email: TEST_EMAIL,
    password: TEST_PASSWORD,
    email_confirm: true,
  });

  if (authError) {
    if (authError.message?.includes('already been registered')) {
      console.log('Auth user already exists. Looking up ID...');
      const { data: { users } } = await supabase.auth.admin.listUsers();
      const existingUser = users?.find((u) => u.email === TEST_EMAIL);
      if (existingUser) {
        // Create agent record linked to existing auth user
        const { error: agentError } = await supabase.from('agents').insert({
          auth_user_id: existingUser.id,
          first_name: TEST_FIRST_NAME,
          last_name: TEST_LAST_NAME,
          email: TEST_EMAIL,
          role: 'agent',
          is_active: true,
          round_robin_weight: 1,
        });
        if (agentError) {
          console.error('Failed to create agent record:', agentError.message);
          process.exit(1);
        }
        console.log('Agent record created for existing auth user.');
        console.log(`\nTest Agent Credentials:`);
        console.log(`  Email:    ${TEST_EMAIL}`);
        console.log(`  Password: ${TEST_PASSWORD}`);
        console.log(`  Role:     agent`);
        return;
      }
    }
    console.error('Failed to create auth user:', authError.message);
    process.exit(1);
  }

  // Create matching agent record
  const { error: agentError } = await supabase.from('agents').insert({
    auth_user_id: authData.user.id,
    first_name: TEST_FIRST_NAME,
    last_name: TEST_LAST_NAME,
    email: TEST_EMAIL,
    role: 'agent',
    is_active: true,
    round_robin_weight: 1,
  });

  if (agentError) {
    // Rollback auth user on failure
    await supabase.auth.admin.deleteUser(authData.user.id);
    console.error('Failed to create agent record:', agentError.message);
    process.exit(1);
  }

  console.log('Test agent created successfully!');
  console.log(`\nTest Agent Credentials:`);
  console.log(`  Email:    ${TEST_EMAIL}`);
  console.log(`  Password: ${TEST_PASSWORD}`);
  console.log(`  Role:     agent`);
}

main().catch((err) => {
  console.error('Unexpected error:', err);
  process.exit(1);
});
