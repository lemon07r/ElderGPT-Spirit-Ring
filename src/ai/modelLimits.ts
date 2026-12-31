import type { ApiProvider } from '../config/settings';
import { normalizeChatUrl } from './client';

export interface ModelLimits {
  contextWindow: number;
  maxOutput: number;
}

export const DEFAULT_CONTEXT_WINDOW = 32768;
export const DEFAULT_MAX_OUTPUT = 4096;
const PROBE_TIMEOUT_MS = 5000;

const MODEL_TABLE: Record<string, ModelLimits> = {
  'gpt-5.4':       { contextWindow: 272000,  maxOutput: 128000 },
  'gpt-5.4-mini':  { contextWindow: 400000,  maxOutput: 128000 },
  'gpt-5.4-nano':  { contextWindow: 400000,  maxOutput: 128000 },
  'gpt-4.1':       { contextWindow: 1000000, maxOutput: 32768 },
  'gpt-4.1-mini':  { contextWindow: 1000000, maxOutput: 32768 },
  'gpt-4.1-nano':  { contextWindow: 1000000, maxOutput: 32768 },
  'gpt-4o':        { contextWindow: 128000,  maxOutput: 16384 },
  'gpt-4o-mini':   { contextWindow: 128000,  maxOutput: 16384 },
  'o3':            { contextWindow: 200000,  maxOutput: 100000 },
  'o3-mini':       { contextWindow: 200000,  maxOutput: 100000 },
  'o4-mini':       { contextWindow: 200000,  maxOutput: 100000 },
  'claude-opus-4':          { contextWindow: 1000000, maxOutput: 128000 },
  'claude-sonnet-4':        { contextWindow: 1000000, maxOutput: 64000 },
  'claude-sonnet-4.6':      { contextWindow: 1000000, maxOutput: 128000 },
  'claude-haiku-4':         { contextWindow: 200000,  maxOutput: 64000 },
  'claude-haiku-4.5':       { contextWindow: 200000,  maxOutput: 64000 },
  'claude-sonnet-5':        { contextWindow: 1000000, maxOutput: 128000 },
  'claude-haiku-5.5':       { contextWindow: 1000000, maxOutput: 128000 },
  'claude-3-5-sonnet':      { contextWindow: 200000,  maxOutput: 8192 },
  'claude-3-5-haiku':       { contextWindow: 200000,  maxOutput: 8192 },
  'claude-3-opus':          { contextWindow: 200000,  maxOutput: 4096 },
  'claude-3-sonnet':        { contextWindow: 200000,  maxOutput: 4096 },
  'claude-3-haiku':         { contextWindow: 200000,  maxOutput: 4096 },
  'gemini-2.5-flash':       { contextWindow: 1048576, maxOutput: 65536 },
  'gemini-2.5-pro':         { contextWindow: 1048576, maxOutput: 65536 },
  'gemini-3-flash':         { contextWindow: 1048576, maxOutput: 65536 },
  'gemini-3.5-flash':       { contextWindow: 1048576, maxOutput: 65536 },
  'gemini-3.8-flash':       { contextWindow: 1048576, maxOutput: 65536 },
  'llama3':         { contextWindow: 8192,    maxOutput: 4096 },
  'llama3.1':       { contextWindow: 131072,  maxOutput: 4096 },
  'llama3.2':       { contextWindow: 131072,  maxOutput: 4096 },
  'llama3.3':       { contextWindow: 131072,  maxOutput: 4096 },
  'qwen2.5':        { contextWindow: 131072,  maxOutput: 8192 },
  'qwen3':          { contextWindow: 131072,  maxOutput: 8192 },
  'qwen3.5':        { contextWindow: 256000,  maxOutput: 8192 },
  'gemma2':         { contextWindow: 8192,    maxOutput: 4096 },
  'gemma3':         { contextWindow: 131072,  maxOutput: 8192 },
  'deepseek-r1':    { contextWindow: 128000,  maxOutput: 8192 },
  'deepseek-v3':    { contextWindow: 128000,  maxOutput: 8192 },
  'mistral':        { contextWindow: 32768,   maxOutput: 4096 },
  'mistral-large':  { contextWindow: 131072,  maxOutput: 8192 },
  'kimi-k2':        { contextWindow: 256000,  maxOutput: 8192 },
  'kimi-k2.5':      { contextWindow: 256000,  maxOutput: 8192 },
  'glm-4':          { contextWindow: 131072,  maxOutput: 4096 },
  'glm-4-plus':     { contextWindow: 131072,  maxOutput: 4096 },
  'glm-5':          { contextWindow: 131072,  maxOutput: 8192 },
  'glm-5.1':        { contextWindow: 131072,  maxOutput: 8192 },
  'glm-5.3':        { contextWindow: 1048576, maxOutput: 65536 },
  'glm-z1':         { contextWindow: 131072,  maxOutput: 8192 },
};

const OPENROUTER_TAG_SUFFIX = /:(?:free|exacto|nitro|online|batch|tee|thinking)$/i;

function lookupStatic(modelId: string): ModelLimits {
  const id = modelId.trim().toLowerCase();
  if (!id) {
    return { contextWindow: DEFAULT_CONTEXT_WINDOW, maxOutput: DEFAULT_MAX_OUTPUT };
  }
  const withoutProvider = id.includes('/') ? id.slice(id.indexOf('/') + 1) : id;
  const withoutTag = withoutProvider.replace(OPENROUTER_TAG_SUFFIX, '');
  const candidates = Array.from(new Set([id, withoutProvider, withoutTag]));

  for (const candidate of candidates) {
    if (MODEL_TABLE[candidate]) return MODEL_TABLE[candidate];
  }

  let bestKey = '';
  let bestLimits: ModelLimits | null = null;
  for (const [key, limits] of Object.entries(MODEL_TABLE)) {
    if (key.length > bestKey.length && candidates.some((candidate) => candidate.startsWith(key))) {
      bestKey = key;
      bestLimits = limits;
    }
  }
  return bestLimits ?? { contextWindow: DEFAULT_CONTEXT_WINDOW, maxOutput: DEFAULT_MAX_OUTPUT };
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const id = globalThis.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(id);
  }
}

async function probeAnthropic(baseUrl: string, apiKey: string, modelId: string): Promise<ModelLimits | null> {
  try {
    const res = await fetchWithTimeout(normalizeChatUrl(baseUrl, 'anthropic').replace(/\/messages$/, '/models'), {
      method: 'GET',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      // fetch would forward x-api-key to whatever host a redirect names.
      redirect: 'error',
    });
    if (!res.ok) return null;
    const data = await res.json() as { data?: Array<{ id: string; max_input_tokens?: number; max_tokens?: number }> };
    const model = data.data?.find((m) => m.id === modelId || m.id.startsWith(modelId) || modelId.startsWith(m.id));
    if (model?.max_input_tokens && model?.max_tokens) {
      return { contextWindow: model.max_input_tokens, maxOutput: model.max_tokens };
    }
  } catch { /* probe failed */ }
  return null;
}

async function probeLMStudio(baseUrl: string, modelId: string): Promise<ModelLimits | null> {
  try {
    const url = normalizeChatUrl(baseUrl).replace(/\/v1\/chat\/completions$/, '');
    const res = await fetchWithTimeout(`${url}/api/v0/models`, { method: 'GET', headers: {} });
    if (!res.ok) return null;
    const data = await res.json() as { data?: Array<{ id: string; max_context_length?: number }> };
    const model = data.data?.find((m) => m.id === modelId || modelId.includes(m.id) || m.id.includes(modelId));
    if (model?.max_context_length) {
      return { contextWindow: model.max_context_length, maxOutput: Math.min(model.max_context_length, DEFAULT_MAX_OUTPUT) };
    }
  } catch { /* probe failed */ }
  return null;
}

async function probeOllama(baseUrl: string, modelId: string): Promise<ModelLimits | null> {
  try {
    const url = normalizeChatUrl(baseUrl).replace(/\/v1\/chat\/completions$/, '');
    const res = await fetchWithTimeout(`${url}/api/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelId }),
    });
    if (!res.ok) return null;
    const data = await res.json() as { model_info?: Record<string, unknown> };
    if (!data.model_info) return null;
    const arch = (data.model_info['general.architecture'] as string) || '';
    const ctxLen = data.model_info[`${arch}.context_length`] as number | undefined;
    if (ctxLen && ctxLen > 0) {
      return { contextWindow: ctxLen, maxOutput: Math.min(ctxLen, DEFAULT_MAX_OUTPUT) };
    }
  } catch { /* probe failed */ }
  return null;
}

type OpenRouterModelEntry = {
  id: string;
  context_length?: number;
  top_provider?: { max_completion_tokens?: number };
};

let openRouterModelsCache: OpenRouterModelEntry[] | null = null;

function extractHostname(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const withScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function isOpenRouterHost(host: string): boolean {
  return host === 'openrouter.ai' || host === 'www.openrouter.ai';
}

function isKnownCloudHost(host: string): boolean {
  return isOpenRouterHost(host) || host === 'api.openai.com' || host === 'api.anthropic.com';
}

async function probeOpenRouter(modelId: string): Promise<ModelLimits | null> {
  const normalized = modelId.trim().toLowerCase();
  if (!normalized) return null;
  const withoutTag = normalized.replace(OPENROUTER_TAG_SUFFIX, '');
  try {
    if (!openRouterModelsCache) {
      const res = await fetchWithTimeout('https://openrouter.ai/api/v1/models', { method: 'GET', headers: {} });
      if (!res.ok) return null;
      const data = await res.json() as { data?: OpenRouterModelEntry[] };
      if (!Array.isArray(data.data)) return null;
      openRouterModelsCache = data.data;
    }
    const model =
      openRouterModelsCache.find((entry) => typeof entry?.id === 'string' && entry.id.toLowerCase() === normalized) ??
      openRouterModelsCache.find((entry) => typeof entry?.id === 'string' && entry.id.toLowerCase() === withoutTag);
    if (model?.context_length && model.context_length > 0) {
      return {
        contextWindow: model.context_length,
        maxOutput: model.top_provider?.max_completion_tokens || Math.min(model.context_length, DEFAULT_MAX_OUTPUT),
      };
    }
  } catch { /* probe failed */ }
  return null;
}

let cachedLimits: ModelLimits | null = null;
let cacheKey = '';

export async function detectModelLimits(
  url: string,
  modelId: string,
  apiKey: string,
  provider: ApiProvider,
): Promise<ModelLimits> {
  // A cleared field must not send the key to the default host behind the player's back.
  if (!url.trim()) return lookupStatic(modelId);
  const key = JSON.stringify([provider, url, modelId, apiKey]);
  if (cacheKey === key && cachedLimits) return cachedLimits;

  let result: ModelLimits | null = null;
  const host = extractHostname(url);

  if (isOpenRouterHost(host)) {
    result = await probeOpenRouter(modelId);
  } else if (provider === 'anthropic') {
    result = await probeAnthropic(url, apiKey, modelId);
  } else if (!isKnownCloudHost(host)) {
    result = await probeLMStudio(url, modelId);
    if (!result) result = await probeOllama(url, modelId);
  }

  const limits = result || lookupStatic(modelId);
  cachedLimits = limits;
  cacheKey = key;
  return limits;
}

/** Already detected limits for this connection, or the static table. Never waits on the network. */
export function getKnownModelLimits(url: string, modelId: string, apiKey: string, provider: ApiProvider): ModelLimits {
  return cachedLimits && cacheKey === JSON.stringify([provider, url, modelId, apiKey]) ? cachedLimits : lookupStatic(modelId);
}

export function getStaticModelLimits(modelId: string): ModelLimits {
  return lookupStatic(modelId);
}

export function clearModelLimitsCache() {
  cachedLimits = null;
  cacheKey = '';
  openRouterModelsCache = null;
}
