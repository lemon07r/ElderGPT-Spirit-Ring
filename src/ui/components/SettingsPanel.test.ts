import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_SETTINGS } from '../../config/settings';
import { SettingsPanel } from './SettingsPanel';

test('Test Connection waits as long as the timeout the player set', async () => {
  const originalFetch = global.fetch;
  (globalThis as any).MOD_VERSION = 'test';
  jest.useFakeTimers();
  const createElement = jest.spyOn(React, 'createElement');
  jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    renderToStaticMarkup(React.createElement(SettingsPanel, {
      onClose: jest.fn(), setSettings: jest.fn(),
      settings: { ...DEFAULT_SETTINGS, apiUrl: 'http://localhost:1234', requestTimeoutSeconds: 60 },
    }));
    const button = createElement.mock.calls.find(([type, , ...children]) => type === 'button' && children.includes('Test Connection'));
    let signal: AbortSignal | undefined;
    global.fetch = jest.fn((_url, init) => new Promise((_resolve, reject) => {
      signal = init!.signal!;
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    })) as typeof fetch;
    (button![1] as { onClick: () => void }).onClick();
    await jest.advanceTimersByTimeAsync(59_000);
    expect(signal!.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(2_000);
    expect(signal!.aborted).toBe(true);
  } finally {
    global.fetch = originalFetch;
    delete (globalThis as any).MOD_VERSION;
    jest.useRealTimers();
    jest.restoreAllMocks();
  }
});
