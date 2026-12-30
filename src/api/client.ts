let participantTokenMemory: string | null = null;
let staffTokenMemory: string | null = null;

export function setParticipantToken(token: string | null) {
  participantTokenMemory = token;
}

export function getParticipantToken(): string | null {
  return participantTokenMemory;
}

export function setStaffToken(token: string | null) {
  staffTokenMemory = token;
}

export function getStaffToken(): string | null {
  return staffTokenMemory;
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit & { authScope?: 'participant' | 'staff' | 'none' } = {}
): Promise<T> {
  const { authScope = 'none', headers = {}, body, ...rest } = options;
  const finalHeaders: Record<string, string> = {
    'X-Requested-With': 'DPBI-Portal',
    ...(headers as Record<string, string>),
  };

  if (!(body instanceof FormData) && !finalHeaders['Content-Type']) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  if (authScope === 'participant' && participantTokenMemory) {
    finalHeaders['Authorization'] = `Bearer ${participantTokenMemory}`;
  } else if (authScope === 'staff' && staffTokenMemory) {
    finalHeaders['Authorization'] = `Bearer ${staffTokenMemory}`;
  }

  const res = await fetch(url, {
    ...rest,
    body,
    headers: finalHeaders,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let errMsg = `Permintaan gagal (${res.status})`;
    if (contentType.includes('application/json')) {
      const errJson = await res.json().catch(() => ({}));
      errMsg = errJson.error || errMsg;
      const err = new Error(errMsg) as Error & { fieldErrors?: Record<string, string>; status?: number };
      err.fieldErrors = errJson.fieldErrors;
      err.status = res.status;
      throw err;
    }
    throw new Error(errMsg);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.blob()) as unknown as T;
}

export function downloadWithAuth(url: string, filename: string, scope: 'participant' | 'staff' | 'none' = 'staff') {
  const headers: Record<string, string> = { 'X-Requested-With': 'DPBI-Portal' };
  if (scope === 'participant' && participantTokenMemory) {
    headers['Authorization'] = `Bearer ${participantTokenMemory}`;
  } else if (scope === 'staff' && staffTokenMemory) {
    headers['Authorization'] = `Bearer ${staffTokenMemory}`;
  }
  return fetch(url, { headers, credentials: 'include' })
    .then(async (res) => {
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Gagal mengunduh (${res.status})`);
      }
      return res.blob();
    })
    .then((blob) => {
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    });
}
