import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface SceneErrorBoundaryProps {
  children: React.ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class SceneErrorBoundary extends React.Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  constructor(props: SceneErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): SceneErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unable to initialize 3D WebGL viewport.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-slate-100">
          <div className="max-w-md rounded-2xl border border-amber-400/40 bg-slate-900/90 p-5 text-center shadow-2xl backdrop-blur-md">
            <AlertTriangle className="mx-auto mb-2.5 h-8 w-8 text-amber-400" />
            <h2 className="text-sm font-bold text-white">3D Digital Twin Viewport Interrupted</h2>
            <p className="mt-1.5 text-xs text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-cyan-400"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry 3D Scene
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
