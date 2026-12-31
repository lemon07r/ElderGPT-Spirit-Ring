import React, { useEffect, useRef, useState } from 'react';
import type { ApiProvider, ChatSettings, FontSize, PanelSize, Persona } from '../../config/settings';
import { FONT_SIZES, TIMEOUT_NOTCHES, nearestNotchIndex } from '../../config/settings';
import { AIClient, normalizeChatUrl, type ConnectionTestResult } from '../../ai/client';
import { detectModelLimits, getStaticModelLimits } from '../../ai/modelLimits';
import { isTextEntryElement, schedulePasteFallback } from '../inputShortcuts';
import { MemoryNotesSection } from './MemoryNotesSection';

interface SettingsPanelProps {
  onClose: () => void;
  settings: ChatSettings;
  setSettings: (update: Partial<ChatSettings> | ((previous: ChatSettings) => Partial<ChatSettings> | ChatSettings)) => void;
}

declare const MOD_VERSION: string;

export function SettingsPanel({ onClose, settings, setSettings }: SettingsPanelProps) {
  const [detectedLimits, setDetectedLimits] = useState<{ contextWindow: number; maxOutput: number } | null>(null);
  const [probing, setProbing] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const testAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const staticLimits = getStaticModelLimits(settings.modelId);
    setDetectedLimits(staticLimits);

    let cancelled = false;
    const timer = globalThis.setTimeout(() => {
      setProbing(true);
      void detectModelLimits(settings.apiUrl, settings.modelId, settings.apiKey, settings.provider)
        .then((limits) => { if (!cancelled) setDetectedLimits(limits); })
        .finally(() => { if (!cancelled) setProbing(false); });
    }, 400);
    return () => {
      cancelled = true;
      globalThis.clearTimeout(timer);
    };
  }, [settings.apiUrl, settings.modelId, settings.apiKey, settings.provider]);

  useEffect(() => {
    testAbortRef.current?.abort();
    testAbortRef.current = null;
    setTesting(false);
    setTestResult(null);
  }, [settings.apiUrl, settings.modelId, settings.apiKey, settings.provider]);

  useEffect(() => () => {
    testAbortRef.current?.abort();
  }, []);

  const resolvedEndpoint = normalizeChatUrl(settings.apiUrl, settings.provider);
  const isOpenRouter = isHost(resolvedEndpoint, 'openrouter.ai');
  const activePreset = PRESET_OPTIONS.find(
    (preset) => preset.provider === settings.provider && isHost(resolvedEndpoint, preset.host),
  )?.id;

  const handleTestConnection = async () => {
    testAbortRef.current?.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;
    setTesting(true);
    setTestResult(null);
    try {
      const client = new AIClient({
        url: settings.apiUrl,
        apiKey: settings.apiKey,
        modelId: settings.modelId,
        provider: settings.provider,
        timeoutMs: settings.requestTimeoutSeconds * 1000,
      });
      const result = await client.testConnection(controller.signal);
      if (!controller.signal.aborted) {
        setTestResult(result);
      }
    } finally {
      if (testAbortRef.current === controller) {
        testAbortRef.current = null;
        setTesting(false);
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    const val = type === 'checkbox' ? (e.target as HTMLInputElement).checked : value;
    setSettings({ [name]: val } as Partial<ChatSettings>);
  };
  const handleTextShortcut = (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!event.ctrlKey && !event.metaKey) {
      return;
    }

    event.stopPropagation();

    if (event.altKey || event.key.toLowerCase() !== 'v' || !isTextEntryElement(event.currentTarget)) {
      return;
    }

    schedulePasteFallback(event.currentTarget, event.nativeEvent);
  };
  const stopShortcutPropagation = (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.ctrlKey || event.metaKey) {
      event.stopPropagation();
    }
  };

  const setPersona = (persona: Persona) => {
    setSettings({ persona });
  };

  return (
    <div style={{ flex: 1, padding: '15px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <h3 style={{ margin: '0 0 10px 0', color: '#C5A059' }}>Settings</h3>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Quick Presets</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }}>
          {PRESET_OPTIONS.map((preset) => {
            const isSelected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSettings({ provider: preset.provider, apiUrl: preset.apiUrl })}
                style={{
                  ...providerButtonStyle,
                  padding: '6px 4px',
                  fontSize: '12px',
                  borderColor: isSelected ? '#C5A059' : 'rgba(197, 160, 89, 0.25)',
                  backgroundColor: isSelected ? 'rgba(197, 160, 89, 0.18)' : 'rgba(0,0,0,0.3)',
                  color: isSelected ? '#f3ddab' : '#ddd',
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>API Provider</span>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {PROVIDER_OPTIONS.map((option) => {
            const isSelected = settings.provider === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  const trimmedUrl = settings.apiUrl.trim();
                  if (option.value === 'anthropic' && (
                    trimmedUrl === 'http://localhost:1234/v1/chat/completions' ||
                    trimmedUrl === 'http://localhost:1234/v1' ||
                    trimmedUrl === 'https://api.openai.com/v1'
                  )) {
                    setSettings({ provider: option.value, apiUrl: 'https://api.anthropic.com' });
                  } else if (option.value === 'openai' && (
                    trimmedUrl === 'https://api.anthropic.com' ||
                    trimmedUrl === 'https://api.anthropic.com/v1/messages'
                  )) {
                    setSettings({ provider: option.value, apiUrl: 'http://localhost:1234/v1/chat/completions' });
                  } else {
                    setSettings({ provider: option.value });
                  }
                }}
                style={{
                  ...providerButtonStyle,
                  borderColor: isSelected ? '#C5A059' : 'rgba(197, 160, 89, 0.25)',
                  backgroundColor: isSelected ? 'rgba(197, 160, 89, 0.18)' : 'rgba(0,0,0,0.3)',
                  color: isSelected ? '#f3ddab' : '#ddd',
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>API URL ({settings.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} compatible)</span>
        <input
          name="apiUrl"
          type="text"
          value={settings.apiUrl}
          onChange={handleChange}
          onKeyDownCapture={handleTextShortcut}
          onKeyUpCapture={stopShortcutPropagation}
          onPaste={(event) => event.stopPropagation()}
          onCopyCapture={(event) => event.stopPropagation()}
          onCutCapture={(event) => event.stopPropagation()}
          style={inputStyle}
          placeholder={settings.provider === 'anthropic'
            ? 'Base URL or full /v1/messages endpoint'
            : 'Base URL or full /v1/chat/completions endpoint'}
        />
        <span style={{ color: '#8f8778', fontSize: '11px', wordBreak: 'break-all' }}>
          Endpoint: {resolvedEndpoint}
        </span>
        {isOpenRouter && (
          <p style={{ margin: 0, color: '#d8c69d', fontSize: '11px', lineHeight: 1.35 }}>
            OpenRouter uses OpenAI Compatible mode for all models (including Claude and GPT) with <code>provider/model</code> IDs such as <code>openai/gpt-5.4-mini</code> or <code>anthropic/claude-sonnet-4.6</code>.
          </p>
        )}
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>API Key</span>
        <div style={{ display: 'flex', gap: '6px' }}>
          <input
            name="apiKey"
            type={showKey ? 'text' : 'password'}
            value={settings.apiKey}
            onChange={handleChange}
            onKeyDownCapture={handleTextShortcut}
            onKeyUpCapture={stopShortcutPropagation}
            onPaste={(event) => event.stopPropagation()}
            onCopyCapture={(event) => event.stopPropagation()}
            onCutCapture={(event) => event.stopPropagation()}
            style={{ ...inputStyle, flex: 1, minWidth: 0 }}
          />
          <button
            type="button"
            aria-label={showKey ? 'Hide API key' : 'Show API key'}
            onClick={() => setShowKey((prev) => !prev)}
            style={{
              ...providerButtonStyle,
              padding: '0 10px',
              fontSize: '12px',
              borderColor: 'rgba(197, 160, 89, 0.5)',
              backgroundColor: 'rgba(0,0,0,0.4)',
              color: '#ddd',
            }}
          >
            {showKey ? 'Hide' : 'Show'}
          </button>
        </div>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Model ID</span>
        <input
          name="modelId"
          type="text"
          value={settings.modelId}
          onChange={handleChange}
          onKeyDownCapture={handleTextShortcut}
          onKeyUpCapture={stopShortcutPropagation}
          onPaste={(event) => event.stopPropagation()}
          onCopyCapture={(event) => event.stopPropagation()}
          onCutCapture={(event) => event.stopPropagation()}
          style={inputStyle}
          placeholder={isOpenRouter ? 'e.g., openai/gpt-5.4-mini or anthropic/claude-sonnet-4.6' : 'e.g., kimi-k2.5'}
        />
      </label>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <button
          type="button"
          disabled={testing}
          onClick={() => void handleTestConnection()}
          style={{
            ...providerButtonStyle,
            borderColor: '#C5A059',
            backgroundColor: 'rgba(197, 160, 89, 0.16)',
            color: '#f3ddab',
            opacity: testing ? 0.7 : 1,
          }}
        >
          {testing ? 'Testing connection...' : 'Test Connection'}
        </button>
        {testResult && (
          <p
            style={{
              margin: 0,
              fontSize: '11px',
              lineHeight: 1.35,
              color: testResult.ok ? '#4ade80' : '#f87171',
              wordBreak: 'break-word',
            }}
          >
            {testResult.ok
              ? `Connected (${testResult.latencyMs}ms)`
              : testResult.error || 'Connection failed'}
          </p>
        )}
      </div>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Response / Idle Timeout</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="range"
            min={0}
            max={TIMEOUT_NOTCHES.length - 1}
            step={1}
            list="eldergpt-timeout-notches"
            value={nearestNotchIndex(settings.requestTimeoutSeconds)}
            onChange={(e) => {
              const idx = parseInt(e.target.value, 10);
              setSettings({ requestTimeoutSeconds: TIMEOUT_NOTCHES[idx] });
            }}
            style={{ flex: 1, accentColor: '#C5A059' }}
          />
          <datalist id="eldergpt-timeout-notches">
            {TIMEOUT_NOTCHES.map((v, i) => (
              <option key={v} value={i} />
            ))}
          </datalist>
          <span style={{ color: '#C5A059', fontWeight: 'bold', fontSize: '14px', minWidth: '40px', textAlign: 'right' }}>
            {settings.requestTimeoutSeconds}s
          </span>
        </div>
        <p style={{ margin: 0, color: '#a69d8c', fontSize: '11px', lineHeight: 1.3 }}>
          Live responses: time to first data and maximum silence between incoming data (including thinking or keepalives). Without live response: total request time. Increase for models that think silently.
        </p>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Persona</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
          {PERSONA_OPTIONS.map((option) => {
            const isSelected = settings.persona === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setPersona(option.value)}
                style={{
                  ...personaButtonStyle,
                  borderColor: isSelected ? '#C5A059' : 'rgba(197, 160, 89, 0.25)',
                  backgroundColor: isSelected ? 'rgba(197, 160, 89, 0.18)' : 'rgba(0,0,0,0.3)',
                  color: isSelected ? '#f3ddab' : '#ddd',
                }}
              >
                <span style={{ fontWeight: 700 }}>{option.label}</span>
                <span style={{ fontSize: '12px', color: isSelected ? '#d8c69d' : '#a69d8c' }}>
                  {option.description}
                </span>
              </button>
            );
          })}
        </div>
      </label>

      {settings.persona === 'Custom' && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <span>Custom Prompt</span>
          <textarea
            name="customPrompt"
            value={settings.customPrompt}
            onChange={handleChange}
            onKeyDownCapture={handleTextShortcut}
            onKeyUpCapture={stopShortcutPropagation}
            onPaste={(event) => event.stopPropagation()}
            onCopyCapture={(event) => event.stopPropagation()}
            onCutCapture={(event) => event.stopPropagation()}
            style={{ ...inputStyle, height: '80px' }}
          />
        </label>
      )}

      <MemoryNotesSection notes={settings.memoryNotes} />

      <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <input name="gameLookups" type="checkbox" checked={settings.gameLookups} onChange={handleChange} />
        <span>Let the Elder look things up in the game's records</span>
      </label>
      <p style={{ margin: 0, color: '#a69d8c', fontSize: '12px' }}>Some local models do not support lookups; turn this off if needed.</p>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Text Size</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
          {FONT_SIZE_OPTIONS.map((option) => {
            const isSelected = settings.fontSize === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSettings({ fontSize: option.value })}
                style={{
                  ...providerButtonStyle,
                  borderColor: isSelected ? '#C5A059' : 'rgba(197, 160, 89, 0.25)',
                  backgroundColor: isSelected ? 'rgba(197, 160, 89, 0.18)' : 'rgba(0,0,0,0.3)',
                  color: isSelected ? '#f3ddab' : '#ddd',
                  fontSize: `${FONT_SIZES[option.value]}px`,
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Window Size</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '8px' }}>
          {PANEL_SIZE_OPTIONS.map((option) => {
            const isSelected = settings.panelSize === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSettings({ panelSize: option.value })}
                style={{
                  ...providerButtonStyle,
                  borderColor: isSelected ? '#C5A059' : 'rgba(197, 160, 89, 0.25)',
                  backgroundColor: isSelected ? 'rgba(197, 160, 89, 0.18)' : 'rgba(0,0,0,0.3)',
                  color: isSelected ? '#f3ddab' : '#ddd',
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Context Window {probing ? '(detecting...)' : ''}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="number"
            min={1024}
            step={1024}
            value={settings.contextLimitTokens ?? ''}
            placeholder={detectedLimits ? `Auto (${detectedLimits.contextWindow.toLocaleString()})` : 'Auto'}
            onChange={(e) => {
              const v = e.target.value.trim();
              setSettings({ contextLimitTokens: v ? parseInt(v, 10) || null : null });
            }}
            style={{ ...inputStyle, flex: 1 }}
          />
          <span style={{ color: '#a69d8c', fontSize: '11px', whiteSpace: 'nowrap' }}>tokens</span>
        </div>
        <p style={{ margin: 0, color: '#a69d8c', fontSize: '11px', lineHeight: 1.3 }}>
          Leave blank for auto-detection. Override if your model supports a different context size.
        </p>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Max Output</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            type="number"
            min={256}
            step={256}
            value={settings.outputLimitTokens ?? ''}
            placeholder={detectedLimits ? `Auto (${detectedLimits.maxOutput.toLocaleString()})` : 'Auto'}
            onChange={(e) => {
              const v = e.target.value.trim();
              setSettings({ outputLimitTokens: v ? parseInt(v, 10) || null : null });
            }}
            style={{ ...inputStyle, flex: 1 }}
          />
          <span style={{ color: '#a69d8c', fontSize: '11px', whiteSpace: 'nowrap' }}>tokens</span>
        </div>
      </label>

      <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span>Temperature (optional)</span>
        <input
          type="number"
          min={0}
          max={1}
          step={0.1}
          value={settings.temperature ?? ''}
          placeholder="Provider default"
          onChange={(event) => setSettings({ temperature: event.target.value === '' ? null : Number(event.target.value) })}
          style={inputStyle}
        />
        <p style={{ margin: 0, color: '#a69d8c', fontSize: '11px' }}>Leave blank for the provider default; recommended for reasoning models.</p>
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
        <input name="showStreaming" type="checkbox" checked={settings.showStreaming} onChange={handleChange} />
        <span>Show live response</span>
      </label>
      <p style={{ margin: 0, color: '#a69d8c', fontSize: '12px', lineHeight: 1.4 }}>
        See words as the AI responds. Disable for a polished reveal.
      </p>

      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
        <input name="autoTitle" type="checkbox" checked={settings.autoTitle} onChange={handleChange} />
        <span>Auto-generate chat titles</span>
      </label>
      <p style={{ margin: 0, color: '#a69d8c', fontSize: '12px', lineHeight: 1.4 }}>
        Uses your AI model to generate a short title after your first message.
      </p>

      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
        <input name="proactiveEnabled" type="checkbox" checked={settings.proactiveEnabled} onChange={handleChange} />
        <span>Enable proactive suggestions</span>
      </label>
      <p style={{ margin: 0, color: '#a69d8c', fontSize: '12px', lineHeight: 1.4 }}>
        Uses official modAPI hooks for location, combat, crafting, and major time changes. At most one attempt every 45 seconds, without retries; failures are not shown in the chat, so check with Test Connection first.
      </p>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <button type="button" onClick={onClose} style={{ padding: '8px', backgroundColor: '#C5A059', border: 'none', color: '#0F0F14', fontWeight: 'bold', cursor: 'pointer', borderRadius: '4px' }}>
          Done
        </button>
        <div style={{ textAlign: 'center', color: '#665e50', fontSize: '10px' }}>
          Spirit Ring v{typeof MOD_VERSION !== 'undefined' ? MOD_VERSION : '?'}
        </div>
      </div>
    </div>
  );
}

const PERSONA_OPTIONS: Array<{
  value: Persona;
  label: string;
  description: string;
}> = [
  {
    value: 'Elder',
    label: 'Elder',
    description: 'Lore-focused guidance',
  },
  {
    value: 'Calculator',
    label: 'Calculator',
    description: 'Blunt optimization',
  },
  {
    value: 'Custom',
    label: 'Custom',
    description: 'Use your own prompt',
  },
];

const PROVIDER_OPTIONS: Array<{
  value: ApiProvider;
  label: string;
}> = [
  { value: 'openai', label: 'OpenAI Compatible' },
  { value: 'anthropic', label: 'Anthropic' },
];

const PRESET_OPTIONS: Array<{
  id: string;
  label: string;
  provider: ApiProvider;
  apiUrl: string;
  host: string;
}> = [
  { id: 'openrouter', label: 'OpenRouter', provider: 'openai', apiUrl: 'https://openrouter.ai/api/v1', host: 'openrouter.ai' },
  { id: 'openai', label: 'OpenAI', provider: 'openai', apiUrl: 'https://api.openai.com/v1', host: 'api.openai.com' },
  { id: 'anthropic', label: 'Anthropic', provider: 'anthropic', apiUrl: 'https://api.anthropic.com', host: 'api.anthropic.com' },
  { id: 'local', label: 'Local', provider: 'openai', apiUrl: 'http://localhost:1234/v1', host: 'localhost' },
];

function isHost(urlString: string, expectedHost: string): boolean {
  try {
    const host = new URL(urlString).hostname.toLowerCase();
    return host === expectedHost || (expectedHost === 'localhost' && (host === '127.0.0.1' || host === '0.0.0.0'));
  } catch {
    return false;
  }
}

const FONT_SIZE_OPTIONS: Array<{ value: FontSize; label: string }> = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

const PANEL_SIZE_OPTIONS: Array<{ value: PanelSize; label: string }> = [
  { value: 'compact', label: 'Compact' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
];

const providerButtonStyle = {
  padding: '8px',
  borderRadius: '6px',
  borderStyle: 'solid',
  borderWidth: '1px',
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: '13px',
} as const;

const inputStyle = {
  backgroundColor: 'rgba(0,0,0,0.5)',
  border: '1px solid rgba(197, 160, 89, 0.5)',
  color: 'white',
  padding: '8px',
  borderRadius: '4px',
  outline: 'none',
};

const personaButtonStyle = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: '4px',
  padding: '10px',
  borderRadius: '6px',
  borderStyle: 'solid',
  borderWidth: '1px',
  cursor: 'pointer',
  textAlign: 'left',
} as const;
