import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button, Card } from '../core/ui';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error?.message || 'Сталася неочікувана помилка інтерфейсу.';
    try {
      const parsed = JSON.parse(message) as { error?: string; operationType?: string; path?: string };
      if (parsed && parsed.error && parsed.operationType) {
        message = `Помилка доступу до бази даних (${parsed.operationType} ${parsed.path ?? ''}): ${parsed.error}`;
      }
    } catch {
      // Keep original error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 text-slate-900 dark:text-slate-100">
          <Card className="max-w-md w-full p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold">Помилка застосунку</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 break-words">{this.state.message}</p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => window.location.reload()}
              className="mx-auto"
            >
              <RotateCcw className="h-4 w-4" />
              Перезавантажити
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
