import { clearModelLimitsCache, detectModelLimits, getStaticModelLimits } from './modelLimits';

describe('modelLimits', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearModelLimitsCache();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('strips provider prefixes and OpenRouter tags and prefers longest match', () => {
    expect(getStaticModelLimits('openai/gpt-5.4-mini')).toEqual({
      contextWindow: 400000,
      maxOutput: 128000,
    });
    expect(getStaticModelLimits('anthropic/claude-sonnet-4.6:free')).toEqual({
      contextWindow: 1000000,
      maxOutput: 128000,
    });
    expect(getStaticModelLimits('z-ai/glm-5.3-flash')).toEqual({
      contextWindow: 1048576,
      maxOutput: 65536,
    });
  });

  test('probes OpenRouter /api/v1/models, caches catalog, and skips local probes', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      Response.json({
        data: [
          {
            id: 'z-ai/glm-5.3-flash',
            context_length: 1048576,
            top_provider: { max_completion_tokens: 943718 },
          },
          {
            id: 'anthropic/claude-haiku-5.5',
            context_length: 1000000,
            top_provider: { max_completion_tokens: 128000 },
          },
        ],
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const first = await detectModelLimits('https://openrouter.ai/api/v1', 'z-ai/glm-5.3-flash:free', 'sk-or-test', 'openai');
    expect(first).toEqual({ contextWindow: 1048576, maxOutput: 943718 });

    const second = await detectModelLimits('https://openrouter.ai/api/v1', 'anthropic/claude-haiku-5.5', 'sk-or-test', 'anthropic');
    expect(second).toEqual({ contextWindow: 1000000, maxOutput: 128000 });

    // Catalog should be fetched once and no LM Studio / Ollama probes should be issued.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://openrouter.ai/api/v1/models', expect.anything());
  });

  test('probes the models list beside the resolved endpoint, and again once a refused key is corrected', async () => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(Response.json({ data: [{ id: 'new-claude', max_input_tokens: 500_000, max_tokens: 9000 }] }));
    global.fetch = fetchMock as unknown as typeof fetch;
    const probe = (key: string) => detectModelLimits('api.anthropic.com/v1', 'new-claude', key, 'anthropic');
    expect((await probe('sk-typo')).contextWindow).toBe(32768);
    expect((await probe('sk-right')).contextWindow).toBe(500_000);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/models');
  });

  test('never sends the key to a default or redirected host', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response('', { status: 404 }));
    global.fetch = fetchMock as unknown as typeof fetch;
    await detectModelLimits('  ', 'custom-model', 'sk-custom', 'anthropic');
    expect(fetchMock).not.toHaveBeenCalled();
    await detectModelLimits('https://proxy.example/anthropic', 'custom-model', 'sk-custom', 'anthropic');
    expect(fetchMock).toHaveBeenCalledWith('https://proxy.example/anthropic/v1/models', expect.objectContaining({ redirect: 'error' }));
  });
});
