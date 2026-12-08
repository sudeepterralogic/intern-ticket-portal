import { Component } from "react";
import type { ReactNode } from "react";
import ErrorState from "./ErrorState";

type Props = { children: ReactNode };
type State = { hasError: boolean };

// If a page crashes, show a message instead of a white screen
class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="full-page-message">
          <ErrorState
            message="This page could not be displayed. Please try again."
            onRetry={() => window.location.reload()}
          />
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
