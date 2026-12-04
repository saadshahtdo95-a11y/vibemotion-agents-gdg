export interface FormattedHumanError {
  headline: string;
  detail: string;
  technicalCode: string;
  isConnectionError: boolean;
}

function extractRawMessage(err: unknown): string {
  if (typeof err === 'string') return err.trim();
  if (err instanceof Error) return (err.message || '').trim();
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message?: unknown }).message || '').trim();
  }
  return '';
}

/**
 * Formats any raw API, HTTP, or network error into a clear plain-English
 * explanation paired with a muted technical code underneath.
 */
export function formatHumanError(err: unknown): FormattedHumanError {
  const raw = extractRawMessage(err) || 'Unexpected request error';
  const lower = raw.toLowerCase();

  // 1. Offline / Network unreachable
  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network error') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_connection_refused') ||
    lower.includes('econnrefused') ||
    lower.includes('load failed') ||
    lower.includes('connection lost')
  ) {
    return {
      headline: 'Could not reach VibeMotion servers — check your internet connection.',
      detail: 'We will keep trying to reconnect automatically in the background.',
      technicalCode: 'Network Error · Unable to reach backend',
      isConnectionError: true,
    };
  }

  // 2. HTTP 502 / 504 Bad Gateway / Server restarting or waking up
  if (
    lower.includes('502') ||
    lower.includes('504') ||
    lower.includes('bad gateway') ||
    lower.includes('gateway timeout')
  ) {
    const code = lower.includes('504')
      ? 'HTTP 504 · Gateway Timeout'
      : 'HTTP 502 · Bad Gateway';
    return {
      headline:
        'Server is temporarily waking up or restarting — please wait a few seconds and try again.',
      detail: 'Your prompt and timeline are safe. Click Retry in a moment.',
      technicalCode: code,
      isConnectionError: true,
    };
  }

  // 3. HTTP 503 Overloaded / Model Cascade Exhausted due to high demand
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('all 5 pools busy')
  ) {
    return {
      headline: "Google's AI servers are experiencing heavy traffic right now.",
      detail:
        'All backup Gemini model pools were momentarily busy. Wait a few seconds and click Retry.',
      technicalCode: `HTTP 503 · Service Unavailable${raw.length < 90 ? ` (${raw})` : ''}`,
      isConnectionError: false,
    };
  }

  // 4. HTTP 429 Rate Limit / Quota
  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return {
      headline: 'Too many requests in a short time — wait 15 seconds and retry.',
      detail:
        'You can also switch to a custom API key in API Settings for higher limits.',
      technicalCode: 'HTTP 429 · Rate Limit / Quota Exceeded',
      isConnectionError: false,
    };
  }

  // 5. HTTP 401 / 403 Auth / API Key error
  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('api key') ||
    lower.includes('invalid key')
  ) {
    const code = lower.includes('403')
      ? 'HTTP 403 · Permission Denied'
      : 'HTTP 401 · Authentication Error';
    return {
      headline: 'AI provider authentication failed — check your API Settings.',
      detail:
        'Verify your API key or switch back to Platform Gemini inside API Settings.',
      technicalCode: `${code} · ${raw.slice(0, 95)}`,
      isConnectionError: false,
    };
  }

  // 6. Timeout / Stream interrupted
  if (
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('stream ended without') ||
    lower.includes('aborted')
  ) {
    return {
      headline: 'The AI server took too long to finish your scenes.',
      detail: 'Try clicking Retry — our backup Gemini pools usually respond in a few seconds.',
      technicalCode: `Timeout · ${raw.slice(0, 95)}`,
      isConnectionError: false,
    };
  }

  // 7. Generic HTTP 500 or fallback error
  const httpMatch = raw.match(/\bHTTP\s*(\d{3})\b/i) || raw.match(/\b(4\d{2}|5\d{2})\b/);
  const extractedCode = httpMatch ? `HTTP ${httpMatch[1]}` : 'Request Error';

  return {
    headline: 'Something went wrong while contacting the AI studio backend.',
    detail: 'Please try again or check your active provider in API Settings.',
    technicalCode: `${extractedCode} · ${raw.slice(0, 110)}`,
    isConnectionError: false,
  };
}
