const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

const DEFAULT_TIMEOUT_MS = 10000;
const TOKEN_STORAGE_KEY = 'mockmate_access_token';

let unauthorizedHandler = null;

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function clearStoredToken() {
  setStoredToken('');
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

export class ApiError extends Error {
  constructor(message, { status = 0, isNetworkError = false, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.details = details;
  }
}

async function parseResponseBody(response) {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  try {
    const text = await response.text();
    return text || null;
  } catch {
    return null;
  }
}

/**
 * Reusable fetch-based API request wrapper with timeout, JSON parsing,
 * and structured handling for network, request (4xx), and server (5xx) errors.
 */
export async function apiRequest(path, options = {}) {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    headers = {},
    body,
    ...fetchOptions
  } = options;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const authToken = options.token ?? getStoredToken();
  const requestHeaders = {
    Accept: 'application/json',
    ...(!isFormData && body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...headers,
  };

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      headers: requestHeaders,
      body: isFormData || typeof body === 'string' || body === undefined ? body : JSON.stringify(body),
      signal: options.signal || controller.signal,
    });

    const data = await parseResponseBody(response);

    if (!response.ok) {
      const detail = data && typeof data === 'object' ? data.detail : null;
      const formattedDetail = Array.isArray(detail)
        ? detail
            .map((item) => item?.msg || (typeof item === 'string' ? item : ''))
            .filter(Boolean)
            .join(' ')
        : detail;

      const serverMessage =
        formattedDetail ||
        (data && typeof data === 'object' && data.message) ||
        (typeof data === 'string' && data) ||
        response.statusText;

      if (
        response.status === 401 &&
        !normalizedPath.startsWith('/api/auth/login') &&
        !normalizedPath.startsWith('/api/auth/register')
      ) {
        clearStoredToken();
        unauthorizedHandler?.();
      }

      const isServerError = response.status >= 500;
      throw new ApiError(
        isServerError
          ? `Server error (${response.status}): ${serverMessage || 'Internal server error'}`
          : serverMessage || `Request error (${response.status})`,
        {
          status: response.status,
          isNetworkError: false,
          details: data,
        }
      );
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error?.name === 'AbortError') {
      throw new ApiError('Request timed out while contacting the backend.', {
        status: 0,
        isNetworkError: true,
      });
    }
    throw new ApiError(
      'Unable to reach the backend server. Ensure FastAPI is running.',
      {
        status: 0,
        isNetworkError: true,
      }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export const apiClient = {
  get: (path, options) => apiRequest(path, { ...options, method: 'GET' }),
  post: (path, body, options) => apiRequest(path, { ...options, method: 'POST', body }),
  patch: (path, body, options) => apiRequest(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => apiRequest(path, { ...options, method: 'DELETE' }),
};

export function fetchBackendHealth() {
  return apiClient.get('/api/health');
}

export function fetchQuestions({ stream, subject, difficulty, limit, signal } = {}) {
  const params = new URLSearchParams();
  if (stream) params.set('stream', stream);
  if (subject) params.set('subject', subject);
  if (difficulty) params.set('difficulty', difficulty);
  if (limit) params.set('limit', String(limit));

  const queryString = params.toString();
  const path = queryString ? `/api/questions?${queryString}` : '/api/questions';
  return apiClient.get(path, { signal });
}

function getAudioFilename(mimeType = '') {
  const normalized = mimeType.split(';')[0].trim().toLowerCase();
  const extMap = {
    'audio/webm': 'webm',
    'video/webm': 'webm',
    'audio/ogg': 'ogg',
    'application/ogg': 'ogg',
    'audio/mp4': 'mp4',
    'audio/wav': 'wav',
    'audio/mpeg': 'mp3',
    'audio/flac': 'flac',
  };
  const ext = extMap[normalized] || 'webm';
  return `answer.${ext}`;
}

export function transcribeAudio({ audioBlob, questionId, signal } = {}) {
  const formData = new FormData();
  formData.append('audio', audioBlob, getAudioFilename(audioBlob?.type));
  formData.append('question_id', String(questionId));

  return apiClient.post('/api/transcribe', formData, {
    signal,
    timeoutMs: 120000,
  });
}

export function evaluateAnswer({ questionId, transcript, signal } = {}) {
  return apiClient.post(
    '/api/evaluate',
    {
      question_id: String(questionId),
      transcript: transcript ?? '',
    },
    {
      signal,
      timeoutMs: 120000,
    }
  );
}

export function registerUser({ full_name, email, password } = {}) {
  return apiClient.post('/api/auth/register', {
    full_name,
    email,
    password,
  });
}

export function loginUser({ email, password } = {}) {
  return apiClient.post('/api/auth/login', {
    email,
    password,
  });
}

export function fetchCurrentUser({ signal } = {}) {
  return apiClient.get('/api/auth/me', { signal });
}

export function updateCurrentUser({ full_name } = {}) {
  return apiClient.patch('/api/users/me', { full_name });
}

export function createSession({
  category,
  stream,
  subjects = [],
  difficulty,
  mode,
  total_questions,
} = {}) {
  return apiClient.post('/api/sessions', {
    category,
    stream,
    subjects,
    difficulty,
    mode,
    total_questions,
  });
}

export function fetchSessions({ limit = 20, offset = 0, signal } = {}) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  return apiClient.get(`/api/sessions?${params.toString()}`, { signal });
}

export function fetchSessionDetail(sessionId, { signal } = {}) {
  return apiClient.get(`/api/sessions/${sessionId}`, { signal });
}

export function saveSessionAnswer({
  sessionId,
  questionId,
  transcript = '',
  isSkipped = false,
} = {}) {
  return apiClient.post(`/api/sessions/${sessionId}/answers`, {
    question_id: String(questionId),
    transcript: transcript ?? '',
    is_skipped: Boolean(isSkipped),
  });
}

export function evaluateSessionAnswer({ sessionId, answerId, signal } = {}) {
  return apiClient.post(
    `/api/sessions/${sessionId}/answers/${answerId}/evaluate`,
    {},
    {
      signal,
      timeoutMs: 120000,
    }
  );
}

export function completeSession(sessionId) {
  return apiClient.patch(`/api/sessions/${sessionId}/complete`);
}

export function fetchDashboardAnalytics({ signal } = {}) {
  return apiClient.get('/api/analytics/dashboard', { signal });
}

export function fetchPerformanceAnalytics({ signal } = {}) {
  return apiClient.get('/api/analytics/performance', { signal });
}
