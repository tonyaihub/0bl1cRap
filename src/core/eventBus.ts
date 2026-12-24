import { SheetName, SyncState, ToastMessage } from './types';

export interface AppEvents {
  'data:changed': { sheet: SheetName; ids?: string[] };
  'sync:state': SyncState;
  'module:toggled': { moduleId: string; enabled: boolean };
  'toast:push': ToastMessage;
  'navigate': { route: string; params?: Record<string, string> };
}

type Listener<T> = (payload: T) => void;

class TypedEventBus {
  private listeners: Map<string, Set<Listener<unknown>>> = new Map();

  on<K extends keyof AppEvents>(event: K, listener: Listener<AppEvents[K]>): () => void {
    const existing = this.listeners.get(event) ?? new Set();
    existing.add(listener as Listener<unknown>);
    this.listeners.set(event, existing);
    return () => {
      existing.delete(listener as Listener<unknown>);
    };
  }

  emit<K extends keyof AppEvents>(event: K, payload: AppEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[EventBus] Error in listener for ${event}:`, err);
      }
    });
  }
}

export const eventBus = new TypedEventBus();
