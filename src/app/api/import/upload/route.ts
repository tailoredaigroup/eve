import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/db/supabase-server';
import { validateCsvFile, detectCsvFormat } from '@/lib/importers';
import { parseCsvText } from '@/lib/importers/csv-parser';

const MAX_SIZE_MB = 10;

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const formData = await request.formData();
  const file = formData.get('file') as File | null;

  if (!file) {
    return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  }

  // Validate file
  const validation = validateCsvFile(file.name, file.size, MAX_SIZE_MB);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  // Read file content
  const text = await file.text();
  const { headers } = parseCsvText(text);

  if (headers.length === 0) {
    return NextResponse.json({ error: 'CSV file has no headers' }, { status: 400 });
  }

  // Detect format
  const { format } = detectCsvFormat(text);

  return NextResponse.json({
    filename: file.name,
    size: file.size,
    headers,
    detectedFormat: format,
    rowCount: text.split('\n').filter((l) => l.trim()).length - 1,
  });
}
