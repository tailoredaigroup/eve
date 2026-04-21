/**
 * Follow Up Boss API Client
 *
 * REST client with API key authentication.
 * Docs: https://docs.followupboss.com/reference
 */

const FUB_BASE_URL = 'https://api.followupboss.com/v1';

export interface FubPerson {
  id: number;
  firstName: string;
  lastName: string;
  emails: Array<{ value: string; type: string }>;
  phones: Array<{ value: string; type: string }>;
  addresses: Array<{
    street: string;
    city: string;
    state: string;
    code: string; // zip
    country: string;
  }>;
  stage: string | null;
  tags: string[];
  assignedTo: number | null;
  assignedLenderName: string | null;
  source: string | null;
  sourceUrl: string | null;
  contacted: boolean;
  price: number | null;
  lastActivity: string | null;
  created: string;
  updated: string;
  customFields?: Record<string, string>;
}

export interface FubEvent {
  id: number;
  personId: number;
  type: string;
  description: string;
  created: string;
}

export interface FubListResponse<T> {
  _metadata: {
    total: number;
    limit: number;
    offset: number;
  };
  people?: T[];
  events?: T[];
}

export interface FubApiError {
  status: number;
  message: string;
  retryable: boolean;
}

function getApiKey(): string {
  const key = process.env.FUB_API_KEY;
  if (!key) throw new Error('Missing FUB_API_KEY environment variable');
  return key;
}

function getHeaders(): Record<string, string> {
  return {
    'Authorization': `Basic ${Buffer.from(getApiKey() + ':').toString('base64')}`,
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
}

async function fubFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${FUB_BASE_URL}${path}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      ...getHeaders(),
      ...(options.headers as Record<string, string> ?? {}),
    },
  });

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    const body = await response.text().catch(() => '');
    const error: FubApiError = {
      status: response.status,
      message: `FUB API error ${response.status}: ${body || response.statusText}`,
      retryable,
    };
    throw error;
  }

  return response.json() as Promise<T>;
}

// ============================================================
// People endpoints
// ============================================================

export async function listPeople(
  offset: number = 0,
  limit: number = 100,
  updatedSince?: string
): Promise<FubListResponse<FubPerson>> {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
    sort: 'updated',
  });
  if (updatedSince) {
    params.set('updatedSince', updatedSince);
  }

  return fubFetch<FubListResponse<FubPerson>>(`/people?${params}`);
}

export async function getPerson(id: number): Promise<FubPerson> {
  return fubFetch<FubPerson>(`/people/${id}`);
}

export async function createPerson(
  data: Partial<FubPerson>
): Promise<FubPerson> {
  return fubFetch<FubPerson>('/people', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updatePerson(
  id: number,
  data: Partial<FubPerson>
): Promise<FubPerson> {
  return fubFetch<FubPerson>(`/people/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

// ============================================================
// Events endpoint
// ============================================================

export async function listEvents(
  personId: number,
  offset: number = 0,
  limit: number = 50
): Promise<FubListResponse<FubEvent>> {
  const params = new URLSearchParams({
    personId: String(personId),
    offset: String(offset),
    limit: String(limit),
  });

  return fubFetch<FubListResponse<FubEvent>>(`/events?${params}`);
}

// ============================================================
// Notes endpoint
// ============================================================

export async function addNote(
  personId: number,
  subject: string,
  body: string
): Promise<{ id: number }> {
  return fubFetch<{ id: number }>('/notes', {
    method: 'POST',
    body: JSON.stringify({ personId, subject, body }),
  });
}

// ============================================================
// Tags endpoint
// ============================================================

export async function addTag(
  personId: number,
  tag: string
): Promise<void> {
  await fubFetch('/tags', {
    method: 'POST',
    body: JSON.stringify({ personId, tag }),
  });
}

export async function addTags(
  personId: number,
  tags: string[]
): Promise<void> {
  for (const tag of tags) {
    await addTag(personId, tag);
  }
}
