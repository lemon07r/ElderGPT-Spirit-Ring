import { isEditableInputType, schedulePasteFallback, spliceTextBySelection } from './inputShortcuts';

describe('inputShortcuts', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('treats text-like inputs as editable and excludes non-text controls', () => {
    expect(isEditableInputType('text')).toBe(true);
    expect(isEditableInputType('password')).toBe(true);
    expect(isEditableInputType('email')).toBe(true);
    expect(isEditableInputType('checkbox')).toBe(false);
    expect(isEditableInputType('button')).toBe(false);
  });

  test('splices clipboard text into the current selection', () => {
    expect(spliceTextBySelection('hello world', 6, 11, 'dao')).toEqual({
      nextValue: 'hello dao',
      nextCaret: 9,
    });

    expect(spliceTextBySelection('seek balance', 5, 12, 'harmony')).toEqual({
      nextValue: 'seek harmony',
      nextCaret: 12,
    });
  });

  test('schedulePasteFallback skips fallback when native paste fires and deduplicates per event', () => {
    jest.useFakeTimers();
    const listeners = new Map<string, Set<() => void>>();
    const element = {
      addEventListener: jest.fn((type: string, cb: () => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(cb);
      }),
      removeEventListener: jest.fn((type: string, cb: () => void) => {
        listeners.get(type)?.delete(cb);
      }),
    } as unknown as HTMLInputElement;

    const fallback = jest.fn();
    const keyEvent = new Event('keydown');
    expect(schedulePasteFallback(element, keyEvent, fallback)).toBe(true);
    expect(schedulePasteFallback(element, keyEvent, fallback)).toBe(false);

    // Simulate native paste firing before timer flushes.
    for (const cb of listeners.get('paste') ?? []) cb();
    jest.runAllTimers();
    expect(fallback).not.toHaveBeenCalled();

    // Without native paste, fallback runs once.
    const secondEvent = new Event('keydown');
    expect(schedulePasteFallback(element, secondEvent, fallback)).toBe(true);
    jest.runAllTimers();
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(fallback).toHaveBeenCalledWith(element);
  });
});
