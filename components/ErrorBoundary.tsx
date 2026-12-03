import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('Erro inesperado na interface:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false });
    window.location.hash = '#/';
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen w-full items-center justify-center bg-background-light dark:bg-background-dark p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-8 shadow-xl text-center space-y-4">
            <div className="size-16 rounded-2xl bg-red-500/10 text-red-500 mx-auto flex items-center justify-center">
              <span className="material-symbols-outlined text-4xl">error</span>
            </div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white font-display">
              Algo inesperado aconteceu
            </h1>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Ocorreu uma falha ao renderizar esta tela. Você pode recarregar o sistema ou retornar à página inicial.
            </p>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full py-3 px-4 rounded-xl bg-primary text-[#0d1b14] font-bold text-sm hover:opacity-90 cursor-pointer"
              >
                Recarregar Sistema
              </button>
              <button
                type="button"
                onClick={this.handleGoHome}
                className="w-full py-2.5 px-4 rounded-xl bg-gray-100 dark:bg-white/5 text-gray-700 dark:text-gray-300 font-semibold text-sm hover:bg-gray-200 dark:hover:bg-white/10 cursor-pointer"
              >
                Voltar ao Início
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
