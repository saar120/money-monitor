export function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  if (ms < 1000) return `${ms}ms`;
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}
