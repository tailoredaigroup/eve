import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/db/supabase-client';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';

export async function POST(request: Request) {
  try {
    // Require authenticated admin user to create accounts
    const authClient = await createSupabaseServerClient();
    const { data: { user } } = await authClient.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required. Contact your administrator for access.' },
        { status: 401 }
      );
    }

    const supabaseService = createServiceClient();

    // Verify requesting user is an admin
    const { data: requestingAgent } = await supabaseService
      .from('agents')
      .select('role')
      .eq('auth_user_id', user.id)
      .single();

    if (!requestingAgent || (requestingAgent.role !== 'admin' && requestingAgent.role !== 'coordinator')) {
      return NextResponse.json(
        { error: 'Only administrators and coordinators can create new accounts.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { email, password, firstName, lastName } = body;

    if (!email || !password || !firstName || !lastName) {
      return NextResponse.json(
        { error: 'All fields are required.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: 'Password must be at least 6 characters.' },
        { status: 400 }
      );
    }

    const supabase = supabaseService;

    // Create auth user via admin API
    const { data: authData, error: authError } =
      await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (authError) {
      // Map common Supabase auth errors to user-friendly messages
      if (authError.message?.includes('already been registered')) {
        return NextResponse.json(
          { error: 'An account with this email already exists.' },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: authError.message || 'Failed to create account.' },
        { status: 400 }
      );
    }

    // Create matching agent record
    const { error: agentError } = await supabase.from('agents').insert({
      auth_user_id: authData.user.id,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.toLowerCase().trim(),
      role: 'agent',
      is_active: true,
      is_realtor: true,
      round_robin_weight: 1,
    });

    if (agentError) {
      // Rollback: delete the auth user if agent creation fails
      await supabase.auth.admin.deleteUser(authData.user.id);
      return NextResponse.json(
        { error: 'Failed to create agent profile. Please try again.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid request.' },
      { status: 400 }
    );
  }
}
