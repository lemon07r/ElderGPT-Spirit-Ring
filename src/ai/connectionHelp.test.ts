import { AIClient } from './client';

const local = 'http://localhost:1234/v1';
const cloud = 'https://api.example.com/v1';

async function failure(url: string, reply: () => Promise<Response>, options: { apiKey?: string; stream?: boolean } = {}) {
  const fetchMock = jest.fn(reply);
  global.fetch = fetchMock as unknown as typeof fetch;
  const client = new AIClient({ url, apiKey: options.apiKey ?? 'key', modelId: 'some-model' });
  const messages = [{ role: 'user' as const, content: 'hi' }];
  const pending = options.stream ? client.chatStream(messages, jest.fn()) : client.chat(messages);
  await jest.runAllTimersAsync();
  return { result: await pending, attempts: fetchMock.mock.calls.length };
}

describe('connection failures tell the player what to check', () => {
  const originalFetch = global.fetch;
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => { global.fetch = originalFetch; jest.useRealTimers(); });

  test.each([
    [401, { error: { message: 'No auth' } }, 'key', 'refused the API key'],
    [401, { error: { message: 'No auth' } }, '', 'needs an API key, and none is set'],
    [402, { error: { message: 'Payment required' } }, 'key', 'out of credit or quota'],
    [429, { error: { message: 'You exceeded your current quota' } }, 'key', 'out of credit or quota'],
    [429, { error: { message: 'Slow down' } }, 'key', 'limiting requests'],
    [404, { error: 'model "some-model" not found, try pulling it first' }, 'key', 'Check the Model ID in Settings: "some-model"'],
    [404, { detail: 'Not Found' }, 'key', 'The request went to https://api.example.com/v1/chat/completions'],
    [400, { error: { message: "This model's maximum context length is 8192 tokens" } }, 'key', 'too long for this model'],
    [400, [{ error: { message: 'some-model is not a valid model ID' } }], 'key', 'Check the Model ID'],
    [503, { message: 'Overloaded' }, 'key', "on the provider's side"],
  ])('HTTP %s %j (key "%s")', async (status, body, apiKey, hint) => {
    const { result } = await failure(cloud, async () => Response.json(body, { status }), { apiKey });
    const first = (Array.isArray(body) ? body[0] : body) as any;
    const reason = first.error?.message ?? first.error ?? first.detail ?? first.message;
    expect(result.error).toBe(true);
    expect(result.text).toContain(reason);
    expect(result.text).toContain(hint);
  });

  test('separates an unreachable local server, an unreachable provider and an unsendable key', async () => {
    const offline = () => Promise.reject(new TypeError('Failed to fetch'));
    expect((await failure(local, offline)).result.text).toContain('Nothing answered at http://localhost:1234');
    expect((await failure(cloud, offline)).result.text).toContain('Could not reach api.example.com');
    expect((await failure(cloud, offline, { apiKey: 'sk-1\u200b23' })).result.text).toContain('character that cannot be sent');
  });

  test('a timeout names the setting to raise', async () => {
    const fetchHang = jest.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    global.fetch = fetchHang as unknown as typeof fetch;
    const pending = new AIClient({ url: local, apiKey: '', timeoutMs: 10_000 }).chat([{ role: 'user', content: 'hi' }]);
    await jest.runAllTimersAsync();
    expect((await pending).text).toMatch(/timed out after 10 seconds.*Response \/ Idle Timeout/);
  });

  test.each([false, true])('HTTP 200 without a chat reply is a failure, not a successful connection (stream=%s)', async (stream) => {
    // LM Studio answers unknown paths this way.
    const wrongPath = await failure(local, async () => Response.json({ error: 'Unexpected endpoint or method. (POST /v2/chat)' }), { stream });
    expect(wrongPath.result).toMatchObject({ error: true, text: expect.stringContaining('Unexpected endpoint or method') });
    expect(wrongPath.result.text).toContain('Check the API URL');
    expect(wrongPath.attempts).toBe(1);
  });

  test('Test Connection does not report a web page as connected', async () => {
    global.fetch = jest.fn().mockResolvedValue(new Response('<html>Welcome</html>', { headers: { 'Content-Type': 'text/html' } }));
    const pending = new AIClient({ url: cloud, apiKey: 'key' }).testConnection();
    await jest.runAllTimersAsync();
    const result = await pending;
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('not with a chat reply') });
    expect(result.error).not.toContain('heavenly');
  });

  test('a provider error code inside HTTP 200 is retried like the real status', async () => {
    const { result, attempts } = await failure(cloud, async () => Response.json({ error: { code: 429, message: 'Busy' } }));
    expect(result.apiStatus).toBe(429);
    expect(attempts).toBe(3);
  });

  test('a server that ignores streaming still delivers its answer', async () => {
    const { result } = await failure(local, async () => Response.json({ choices: [{ message: { content: 'Whole answer' } }] }), { stream: true });
    expect(result).toEqual({ text: 'Whole answer' });
  });

  test.each([
    ['the configured key as Model ID', { apiKey: 'secret.Key+1', modelId: 'secret.Key+1' }, 'secret.Key+1'],
    ['another key as Model ID', { apiKey: '', modelId: 'sk-or-v1-0123456789abcdef' }, 'sk-or-v1-0123456789abcdef'],
    ['the key as host', { apiKey: 'sk-ABCdef123', url: 'sk-ABCdef123' }, 'sk-ABCdef123'],
    ['the key in the path', { apiKey: 'sk-ABCdef123', url: 'https://api.example.com/sk-ABCdef123' }, 'sk-ABCdef123'],
  ])('never quotes a key pasted into the wrong field: %s', async (_name, options, key) => {
    for (const reply of [
      async () => Response.json({ error: { message: `model ${key} not found` } }, { status: 404 }),
      async () => Response.json({ detail: 'Not Found' }, { status: 404 }),
      async () => Response.json({ detail: 'Forbidden' }, { status: 403 }),
      () => Promise.reject(new TypeError('Failed to fetch')),
    ]) {
      global.fetch = jest.fn(reply) as unknown as typeof fetch;
      const pending = new AIClient({ url: cloud, ...options }).chat([{ role: 'user', content: 'hi' }]);
      await jest.runAllTimersAsync();
      const result = await pending;
      expect(result.error).toBe(true);
      expect(JSON.stringify(result).toLowerCase()).not.toContain(key.toLowerCase());
    }
  });

  test.each([
    ['openai', { choices: [] }, 'not with a chat reply'],
    ['openai', { choices: [], error: { message: 'Model is not loaded' } }, 'Model is not loaded'],
    ['openai', { choices: [{ message: { content: '' } }], error: 'Out of memory' }, 'Out of memory'],
    ['anthropic', { content: [] }, 'not with a chat reply'],
    ['anthropic', { content: [], error: { message: 'Bad upstream' } }, 'Bad upstream'],
  ] as const)('Test Connection fails on HTTP 200 from %s with %j', async (provider, body, reason) => {
    global.fetch = jest.fn(async () => Response.json(body)) as unknown as typeof fetch;
    const pending = new AIClient({ url: cloud, apiKey: 'sk-1', provider }).testConnection();
    await jest.runAllTimersAsync();
    expect(await pending).toMatchObject({ ok: false, error: expect.stringContaining(reason) });
  });

  test.each([
    ['openai', { choices: [{ message: { content: '' }, finish_reason: 'stop' }] }],
    ['anthropic', { content: [], stop_reason: 'end_turn' }],
  ] as const)('a finished but empty %s reply still proves the connection', async (provider, body) => {
    global.fetch = jest.fn(async () => Response.json(body)) as unknown as typeof fetch;
    const pending = new AIClient({ url: cloud, apiKey: 'sk-1', provider }).testConnection();
    await jest.runAllTimersAsync();
    expect((await pending).ok).toBe(true);
  });
});
