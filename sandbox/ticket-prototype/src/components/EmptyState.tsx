import Icon, { type IconName } from "./Icon";

type Props = {
  title: string;
  message?: string;
  icon?: IconName;
};

function EmptyState({ title, message, icon = "inbox" }: Props) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={24} />
      </span>
      <p className="empty-title">{title}</p>
      {message && <p className="text-muted">{message}</p>}
    </div>
  );
}

export default EmptyState;
