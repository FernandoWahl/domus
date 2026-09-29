import type { vRole } from './vRole';

declare module 'vue' {
  interface GlobalDirectives {
    vRole: typeof vRole;
  }
}

export {};
