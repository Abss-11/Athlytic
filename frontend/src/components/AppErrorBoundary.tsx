import { Component, type ErrorInfo, type ReactNode } from "react";
import { captureException } from "../lib/sentry";

type Props = { children: ReactNode };
type State = { hasError: boolean };

export default class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Athlytic UI failed to render", { message: error.message, componentStack: info.componentStack });
    captureException(error);
  }

  handleRetry = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="flex min-h-screen items-center justify-center bg-app px-4 py-8">
        <section className="surface-card w-full max-w-md p-8 text-center">
          <p className="field-label">Athlytic could not load this screen</p>
          <h1 className="mt-3 text-3xl font-bold text-app-text">Try loading it again.</h1>
          <p className="mt-3 text-sm leading-6 text-app-text-soft">
            Your session was not changed. Reload the app, or return to login if the problem continues.
          </p>
          <button type="button" className="mt-6 rounded-2xl bg-app-primary px-5 py-3 font-semibold text-white" onClick={this.handleRetry}>
            Retry
          </button>
        </section>
      </main>
    );
  }
}
