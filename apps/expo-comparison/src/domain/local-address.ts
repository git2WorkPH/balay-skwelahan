export function localAddress(input: string): string | undefined {
  const match = /^https:\/\/([a-z0-9.-]+)(?::([0-9]+))?\/?$/i.exec(input.trim());
  const host = match?.[1]?.toLowerCase();
  if (!host) return undefined;
  const port = match?.[2] ? Number(match[2]) : undefined;
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) return undefined;
  if (host === 'localhost' || /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+local$/.test(host)) {
    return 'https://' + host + (port && port !== 443 ? ':' + port : '');
  }
  const segments = host.split('.');
  if (segments.length !== 4 || segments.some((part) => !/^(?:0|[1-9][0-9]{0,2})$/.test(part) || Number(part) > 255)) return undefined;
  const [a, b] = segments.map(Number);
  if (!(a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b !== undefined && b >= 16 && b <= 31))) return undefined;
  return 'https://' + host + (port && port !== 443 ? ':' + port : '');
}
