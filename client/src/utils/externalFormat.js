export function formatExternalDateTime(value) {
  if (!value) return 'Not synced yet';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not synced yet';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function externalScoreLabel(score) {
  const team = score?.team || score?.inning || 'Innings';
  return `${team} ${score?.runs ?? 0}/${score?.wickets ?? 0}`;
}

export function externalProviderIsUnavailable(provider) {
  return provider?.status === 'disabled' || provider?.status === 'not_configured';
}
