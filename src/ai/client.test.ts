import { AIClient, normalizeChatUrl } from './client';

describe('AIClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('normalizes base URLs to chat completions endpoints', () => {
    expect(normalizeChatUrl('http://localhost:1234')).toBe('http://localhost:1234/v1/chat/completions');
    expect(normalizeChatUrl('http://localhost:1234/v1')).toBe('http://localhost:1234/v1/chat/completions');
    expect(normalizeChatUrl('http://localhost:1234/v1/chat/completions')).toBe(
      'http://localhost:1234/v1/chat/completions',
    );
  });

  test.each([
    ['https://generativelanguage.googleapis.com/v1beta/openai/', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
    ['https://api.z.ai/api/paas/v4', 'https://api.z.ai/api/paas/v4/chat/completions'],
    ['http://localhost:1234/v1/models', 'http://localhost:1234/v1/chat/completions'],
    ['192.168.1.20:1234', 'http://192.168.1.20:1234/v1/chat/completions'],
    ['10.example.com/v1', 'https://10.example.com/v1/chat/completions'],
    ['https://example.com/custom/route', 'https://example.com/custom/route'],
  ])('completes the documented base URL %s', (url, endpoint) => {
    expect(normalizeChatUrl(url)).toBe(endpoint);
  });

  test('normalizes Anthropic URLs to messages endpoints', () => {
    expect(normalizeChatUrl('https://api.anthropic.com', 'anthropic')).toBe(
      'https://api.anthropic.com/v1/messages',
    );
    expect(normalizeChatUrl('https://api.anthropic.com/v1/messages', 'anthropic')).toBe(
      'https://api.anthropic.com/v1/messages',
    );
    expect(normalizeChatUrl('https://api.minimax.io/anthropic', 'anthropic')).toBe(
      'https://api.minimax.io/anthropic/v1/messages',
    );
  });

  test('defaults to Anthropic messages endpoint when URL is empty and provider is anthropic', () => {
    expect(normalizeChatUrl('', 'anthropic')).toBe('https://api.anthropic.com/v1/messages');
  });

  test('parses structured assistant content arrays', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: [
                { type: 'output_text', text: 'The Dao ' },
                { type: 'output_text', text: 'flows clearly.' },
              ],
            },
          },
        ],
      }),
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const client = new AIClient('http://localhost:1234', '', 'gpt-test');
    const response = await client.chat([{ role: 'user', content: 'Guide me.' }]);

    expect(response).toEqual({ text: 'The Dao flows clearly.' });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:1234/v1/chat/completions',
      expect.objectContaining({
        method: 'POST',
      }),
    );
  });

  test('falls back to the default model when modelId is blank', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: 'The ring answers.',
            },
          },
        ],
      }),
    });

    global.fetch = fetchMock as unknown as typeof fetch;

    const client = new AIClient('http://localhost:1234', '', '   ');
    await client.chat([{ role: 'user', content: 'Guide me.' }]);

    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:1234/v1/chat/completions',
      expect.objectContaining({
        body: JSON.stringify({
          model: 'kimi-k2.5',
          messages: [{ role: 'user', content: 'Guide me.' }],
        }),
      }),
    );
  });

  test('surfaces API error bodies', async () => {
    global.fetch = jest.fn().mockResolvedValue(Response.json({
      error: { message: 'Bad API key' },
    }, { status: 401 }));

    const client = new AIClient('http://localhost:1234', 'bad-key', 'gpt-test');
    const response = await client.chat([{ role: 'user', content: 'Guide me.' }]);

    expect(response.text).toContain('Bad API key');
    expect(response.error).toBe(true);
  });

  test('uses configurable timeout from options', async () => {
    const fetchMock = jest.fn().mockImplementation((_url: string, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        });
      });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const client = new AIClient({
      url: 'http://localhost:1234',
      apiKey: '',
      modelId: 'test',
      timeoutMs: 100,
    });

    const response = await client.chat([{ role: 'user', content: 'Guide me.' }]);
    expect(response.text).toContain('timed out');
  }, 10_000);

  describe('Anthropic provider', () => {
    test('sends system message as top-level parameter', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          content: [{ type: 'text', text: 'The elder speaks.' }],
        }),
      });

      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new AIClient({
        url: 'https://api.anthropic.com',
        apiKey: 'test-key',
        modelId: 'claude-3',
        provider: 'anthropic',
      });

      const response = await client.chat([
        { role: 'system', content: 'You are an elder.' },
        { role: 'user', content: 'Guide me.' },
      ]);

      expect(response).toEqual({ text: 'The elder speaks.' });

      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body.system).toEqual([{ type: 'text', text: 'You are an elder.', cache_control: { type: 'ephemeral' } }]);
      expect(body.messages).toEqual([{ role: 'user', content: 'Guide me.' }]);
      expect(body.max_tokens).toBe(4096);
      expect(body.temperature).toBeUndefined();
    });

    test('uses x-api-key header and anthropic-version', async () => {
      const fetchMock = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          content: [{ type: 'text', text: 'ok' }],
        }),
      });

      global.fetch = fetchMock as unknown as typeof fetch;

      const client = new AIClient({
        url: 'https://api.anthropic.com',
        apiKey: 'sk-ant-test',
        modelId: 'claude-3',
        provider: 'anthropic',
      });

      await client.chat([{ role: 'user', content: 'test' }]);

      const headers = fetchMock.mock.calls[0][1].headers;
      expect(headers['x-api-key']).toBe('sk-ant-test');
      expect(headers['anthropic-version']).toBe('2023-06-01');
      expect(headers['Authorization']).toBeUndefined();
    });

    test('surfaces Anthropic error bodies', async () => {
      global.fetch = jest.fn().mockResolvedValue(Response.json({
        error: { type: 'authentication_error', message: 'Invalid API key' },
      }, { status: 401 }));

      const client = new AIClient({
        url: 'https://api.anthropic.com',
        apiKey: 'bad',
        modelId: 'claude-3',
        provider: 'anthropic',
      });

      const response = await client.chat([{ role: 'user', content: 'test' }]);
      expect(response.text).toContain('Invalid API key');
    });
  });

  describe('OpenRouter and diagnostics', () => {
    test('normalizes OpenRouter, schemeless, and mismatched provider URLs', () => {
      expect(normalizeChatUrl('https://openrouter.ai')).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(normalizeChatUrl('https://openrouter.ai/api')).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(normalizeChatUrl('https://openrouter.ai/api/v1')).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(normalizeChatUrl('openrouter.ai/api/v1')).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(normalizeChatUrl('www.openrouter.ai/api/v1')).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(normalizeChatUrl('https://openrouter.ai/anthropic/claude-haiku-5.5')).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(normalizeChatUrl('https://openrouter.ai/api/v1/models?q=x', 'anthropic')).toBe('https://openrouter.ai/api/v1/messages');
      expect(normalizeChatUrl('https://openrouter.ai/api', 'anthropic')).toBe('https://openrouter.ai/api/v1/messages');
      expect(normalizeChatUrl('https://openrouter.ai/v1/messages')).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(normalizeChatUrl('https://openrouter.ai/v1/chat/completions', 'anthropic')).toBe('https://openrouter.ai/api/v1/messages');
      expect(normalizeChatUrl('localhost:1234')).toBe('http://localhost:1234/v1/chat/completions');
      expect(normalizeChatUrl('https://openrouter.ai/api/v1/messages', 'openai')).toBe(
        'https://openrouter.ai/api/v1/chat/completions',
      );
      expect(normalizeChatUrl('https://openrouter.ai/api/v1/chat/completions', 'anthropic')).toBe(
        'https://openrouter.ai/api/v1/messages',
      );
    });

    test('sanitizes HTML error pages and extracts OpenRouter metadata.raw', async () => {
      global.fetch = jest.fn()
        .mockResolvedValueOnce(new Response('<!DOCTYPE html><html><body>Not Found</body></html>', { status: 404 }))
        .mockResolvedValueOnce(Response.json({
          error: {
            message: 'Provider returned error',
            metadata: {
              provider_name: 'UpstreamX',
              raw: JSON.stringify({ error: { message: 'Model overloaded on UpstreamX' } }),
            },
          },
        }, { status: 400 }));

      const htmlRes = await new AIClient('https://openrouter.ai', 'sk-test-key', 'm').chat([{ role: 'user', content: 'hi' }]);
      expect(htmlRes.error).toBe(true);
      expect(htmlRes.text).toContain('HTTP 404 (received HTML instead of JSON');
      expect(htmlRes.text).not.toContain('<!DOCTYPE');

      const metaRes = await new AIClient('https://openrouter.ai/api/v1', 'sk-test-key', 'm').chat([{ role: 'user', content: 'hi' }]);
      expect(metaRes.error).toBe(true);
      expect(metaRes.text).toContain('Provider returned error (UpstreamX): Model overloaded on UpstreamX');
    });

    test('hints at provider/URL mismatch when stream ends without provider-matching events', async () => {
      global.fetch = jest.fn().mockResolvedValue(
        new Response('data: {"type":"message_start","message":{"id":"1"}}\n\n'),
      );
      const res = await new AIClient({ url: 'https://openrouter.ai/api/v1', apiKey: 'sk-test-key', provider: 'openai' })
        .chatStream([{ role: 'user', content: 'hi' }], jest.fn());
      expect(res.error).toBe(true);
      expect(res.text).toContain('Stream ended before a completion event (check API Provider and API URL match)');
    });

    test('testConnection returns latency on success and redacted error on failure', async () => {
      const secret = 'sk-or-v1-secret-123';
      global.fetch = jest.fn()
        .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: 'OK' } }] }))
        .mockResolvedValueOnce(Response.json({ error: { message: `Invalid key ${secret}` } }, { status: 401 }));

      const client = new AIClient({ url: 'https://openrouter.ai/api/v1', apiKey: secret, modelId: 'z-ai/glm-5.3-flash' });
      const okResult = await client.testConnection();
      expect(okResult.ok).toBe(true);
      expect(okResult.endpoint).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(okResult.latencyMs).toBeGreaterThanOrEqual(0);

      const errResult = await client.testConnection();
      expect(errResult.ok).toBe(false);
      expect(errResult.status).toBe(401);
      expect(errResult.error).toMatch(/^Invalid key \[REDACTED\]\. openrouter\.ai refused the API key/);
    });
  });
});
