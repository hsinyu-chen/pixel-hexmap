import { vi } from 'vitest';

/** Resolves once `check` throws no more. It waits less long than a test may take, so that the test tells what is wrong and not only that it took too long. */
export const eventually = <T>(check: () => T | Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 200_000 });
