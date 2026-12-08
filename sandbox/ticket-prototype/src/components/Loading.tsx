function Loading({ message = "Loading..." }: { message?: string }) {
  return (
    <div className="state-box" role="status">
      <span className="spinner" />
      <p className="text-muted">{message}</p>
    </div>
  );
}

export default Loading;
