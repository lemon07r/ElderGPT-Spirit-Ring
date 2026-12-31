export interface ConnectionFailure {
  reason: string;
  status?: number;
  timedOut: boolean;
  /** The request failed before the server sent anything. */
  noResponse: boolean;
  url: string;
  apiKey: string;
  modelId: string;
  /** Hides keys in values quoted back to the player; replies are saved with the chat. */
  redact: (value: string) => string;
}

/** This computer or the home network, where servers usually speak plain http. */
export function isPrivateHost(host: string): boolean {
  return /^(?:localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z\d-]+\.local)$/i.test(host);
}

/** What the player can check or change, or '' when the reason speaks for itself. */
export function connectionHint({ reason, status, timedOut, noResponse, url, apiKey, modelId, redact }: ConnectionFailure): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'The API URL in Settings is not a valid web address.';
  }
  const local = isPrivateHost(parsed.hostname);
  const host = redact(parsed.host);
  const model = redact(modelId);

  if (timedOut) {
    return local
      ? 'The local model may still be loading. Try again, or raise Response / Idle Timeout in Settings.'
      : 'Try again, raise Response / Idle Timeout in Settings, or pick a faster model.';
  }
  if (noResponse) {
    // Headers only carry Latin-1; anything else makes fetch throw before sending.
    if (/[^\x20-\xff]/.test(apiKey)) {
      return 'The API key contains a character that cannot be sent, often an invisible one from copying. Clear the field and paste the key again.';
    }
    return local
      ? `Nothing answered at ${redact(parsed.origin)}. Check that the local server is running and that the address and port are right.`
      : `Could not reach ${host}. Check your internet connection, VPN or firewall, and the API URL in Settings.`;
  }
  if (status === undefined) return '';
  if (status === 402 || /insufficient[ _](?:quota|credits?|balance|funds)|credit balance|exceeded your current quota/i.test(reason)) {
    return 'The account behind this API key is out of credit or quota. Top it up, or use a free or local model.';
  }
  if (/context[ _](?:length|window)|maximum context|prompt is too long|too many tokens/i.test(reason) || status === 413) {
    return "The conversation is too long for this model. Start a new chat, or set Context Window in Settings to the model's real size.";
  }
  if (status === 401) {
    return apiKey
      ? `${host} refused the API key. Paste the whole key again and check that it belongs to this provider.`
      : `${host} needs an API key, and none is set in Settings.`;
  }
  if (status === 403) {
    return `${host} does not allow this request. Check that the API key may use the model "${model}" and that the provider serves your region.`;
  }
  if (status === 429) return 'The provider is limiting requests. Wait a minute, or pick another model.';
  if ((status === 400 || status === 404) && /\bmodel\b/i.test(reason)) {
    return `Check the Model ID in Settings: "${model}" must match the provider's name for it exactly.`;
  }
  if (status === 404 || status === 405 || status < 400) {
    return `Check the API URL and API Provider in Settings. The request went to ${redact(parsed.origin + parsed.pathname)}`;
  }
  if (status >= 500) {
    return local
      ? 'The local server failed. Check its window or log for the cause.'
      : 'The problem is on the provider\'s side. Try again later, or pick another model.';
  }
  return '';
}
