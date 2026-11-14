import React, { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('💥 [ErrorBoundary caught render error]:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center bg-[#190e15] text-[#f9c6dc] p-6 text-center font-sans">
          <div className="max-w-md bg-[#281722] p-8 rounded-3xl border border-[#523042] shadow-2xl space-y-4">
            <h2 className="text-lg font-bold text-[#ffc2dd]">
              Đã phát hiện sự cố giao diện
            </h2>
            <p className="text-xs text-[#c79eb0] leading-relaxed">
              {this.state.error?.message || 'Có xung đột trong quá trình hiển thị dữ liệu.'}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  window.location.reload();
                }}
                className="px-5 py-2.5 rounded-2xl bg-[#f9bdd7] hover:bg-[#f5acc9] text-[#5c3244] font-semibold text-xs transition-colors cursor-pointer"
              >
                Tải lại ứng dụng
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
