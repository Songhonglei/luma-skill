/** A stored upstream address from an earlier plugin version is disconnected on load. */
export function isUpstreamRegistry(hostname: string): boolean {
  return hostname.replace(/\.+$/u, '') === 'skill.xfyun.cn';
}

export function activeRegistryAddress(source: string): string {
  try {
    return isUpstreamRegistry(new URL(source).hostname) ? '' : source;
  } catch {
    return source;
  }
}
