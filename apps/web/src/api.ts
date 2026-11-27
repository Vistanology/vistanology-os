export type Identity = { id: string; name: string; email: string };
export type Organization = {
  id: string;
  name: string;
  status: 'active' | 'suspended' | 'closed';
  slug: string;
  timeZone: string;
  products: string[];
  canManageSubscription: boolean;
  roles: string[];
  category: string;
  logoImage: string | null;
};

export class ApiError extends Error {
  constructor(readonly status: number, readonly code?: string, message?: string) {
    super(message ?? 'A solicitação não pôde ser concluída.');
  }
}

export async function request<T>(path: string, method = 'GET', data?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api' + path, {
    method, signal,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store',
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { code?: string; message?: string } | null;
    throw new ApiError(response.status, body?.code, typeof body?.message === 'string' ? body.message : undefined);
  }
  return response.json() as Promise<T>;
}
