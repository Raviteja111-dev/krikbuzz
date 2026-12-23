import { afterEach, describe, expect, it, vi } from 'vitest';
import { createExternalSyncPoller } from '../../server/src/services/externalSyncPoller.js';

const silentLogger = { info() {}, warn() {}, error() {} };

describe('external sync poller', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs one immediate sync, then polls on the interval until stopped', async () => {
    vi.useFakeTimers();
    const service = {
      isReady: () => true,
      syncOnce: vi.fn(async () => ({ ok: true, synced: 1, changed: 0 })),
    };
    const poller = createExternalSyncPoller({
      service,
      intervalMs: 60_000,
      logger: silentLogger,
    });

    expect(poller.start()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(service.syncOnce).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(service.syncOnce).toHaveBeenCalledTimes(2);

    await poller.stop();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(service.syncOnce).toHaveBeenCalledTimes(2);
    expect(poller.getState()).toMatchObject({ running: false, lastResult: { ok: true, synced: 1 } });
  });

  it('does not start when disabled or the provider is not ready', () => {
    const syncOnce = vi.fn();
    const disabled = createExternalSyncPoller({ service: { syncOnce }, enabled: false });
    const notReady = createExternalSyncPoller({
      service: { syncOnce, isReady: () => false },
      enabled: true,
    });

    expect(disabled.start()).toBe(false);
    expect(notReady.start()).toBe(false);
    expect(syncOnce).not.toHaveBeenCalled();
  });
});
