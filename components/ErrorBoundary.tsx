import React from 'react';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { sanitizeStabilityText, stabilityMonitor } from '../utils/stabilityMonitor';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scopeName?: string;
  compact?: boolean;
  onReturnHome?: () => void;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  errorId: string | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '', errorId: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: sanitizeStabilityText(error?.message || 'Unexpected display issue.'),
      errorId: null,
    };
  }

  componentDidCatch(error: Error) {
    const scope = this.props.scopeName || 'application';
    const logged = stabilityMonitor.recordError({
      source: 'error_boundary',
      scope,
      error,
    });
    this.setState({ errorId: logged.id });
    console.error(`[Legends of Equestria] Boundary (${scope}) caught:`, error);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '', errorId: null });
    this.props.onReset?.();
  };

  private handleReturnHome = () => {
    this.setState({ hasError: false, message: '', errorId: null });
    this.props.onReturnHome?.();
  };

  render() {
    if (this.state.hasError) {
      const scope = this.props.scopeName;
      const isScreenScoped = Boolean(scope && scope !== 'application');
      return (
        <div
          className={
            isScreenScoped || this.props.compact
              ? 'mx-auto my-6 max-w-lg rounded-2xl border border-amber-400/35 bg-[#171436] p-6 text-center text-white shadow-xl'
              : 'flex min-h-screen items-center justify-center bg-[#0f0d22] p-6 text-slate-100'
          }
        >
          <div className={isScreenScoped || this.props.compact ? 'space-y-4' : 'max-w-md space-y-4 rounded-2xl border border-rose-400/30 bg-[#171436] p-6 text-center shadow-2xl'}>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/15 text-amber-300">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-amber-200">
                {isScreenScoped ? `${scope} Encountered an Issue` : 'Harmony Archive Stabilized'}
              </h2>
              <p className="mt-1.5 text-xs text-slate-300">
                Your saved progress and account session are safe. You can recover this screen directly without restarting the game.
              </p>
              {this.state.message && (
                <p className="mt-2 rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 font-mono-num text-[11px] text-rose-200">
                  {this.state.message}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Try Again</span>
              </button>
              {this.props.onReturnHome && (
                <button
                  type="button"
                  onClick={this.handleReturnHome}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white hover:bg-white/10"
                >
                  <Home className="h-4 w-4" />
                  <span>Return to Home</span>
                </button>
              )}
              {!isScreenScoped && (
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  <span>Reload Game</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
