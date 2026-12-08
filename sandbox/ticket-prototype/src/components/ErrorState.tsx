import Icon from "./Icon";

type Props = {
  title?: string;
  message: string;
  onRetry?: () => void;
};

function ErrorState({ title = "Something went wrong", message, onRetry }: Props) {
  return (
    <div className="empty-state" role="alert">
      <span className="empty-icon error-icon">
        <Icon name="open" size={24} />
      </span>
      <p className="empty-title">{title}</p>
      <p className="text-muted">{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-primary state-action" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export default ErrorState;
