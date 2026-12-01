export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'SIPOSYANDU');

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => ({})) : {};

  if (!response.ok || (response.status !== 204 && !isJson)) {
    const fallbackMessage = !isJson
      ? `Server API (${response.status}) tidak mengembalikan JSON. Periksa konfigurasi fungsi /api dan environment Vercel.`
      : 'Terjadi kesalahan saat memproses permintaan.';
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : fallbackMessage,
      response.status || 500
    );
  }
  return data as T;
}
