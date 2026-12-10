import type { PardusDbApi } from '../../electron/preload';

declare global {
  interface Window {
    pardusDb: PardusDbApi;
  }
}

export {};
