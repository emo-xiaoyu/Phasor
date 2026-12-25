import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { MESSAGES } from '../i18n';
import { usePhasorStore } from '../store';

interface ErrorBoundaryProps {
  children: ReactNode;
  scope?: 'app' | 'pane';
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: ''
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || String(error)
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Phasor ErrorBoundary]', error, info.componentStack);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '' });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const locale = usePhasorStore.getState().locale;
    const copy = MESSAGES[locale].app.errorBoundary;
    const isFullApp = this.props.scope === 'app';

    return (
      <div
        className={`flex flex-1 flex-col items-center justify-center bg-[var(--surface-bg)] p-6 text-slate-800 ${
          isFullApp ? 'h-screen w-screen' : 'h-full w-full'
        }`}
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm">
          <div className="mb-3 flex items-center gap-2.5 text-rose-600">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">{copy.title}</h2>
          </div>
          <p className="mb-3 text-xs leading-relaxed text-slate-500">{copy.subtitle}</p>
          {this.state.errorMessage && (
            <pre className="mb-4 max-h-28 overflow-auto rounded-lg border border-rose-100 bg-rose-50/70 p-2.5 font-mono text-[11px] text-rose-800">
              {this.state.errorMessage}
            </pre>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:text-sky-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{copy.retry}</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
            >
              <span>{copy.reload}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
