const parseIPv4 = (text) => {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  if (!parts.every((part) => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return null;
  return parts.reduce((value, part) => (value << 8n) | BigInt(part), 0n);
};

const parseIPv6 = (text) => {
  let address = text.toLowerCase();
  if (!address.includes(':')) return null;
  if (address.includes('.')) {
    const separator = address.lastIndexOf(':') + 1;
    const ipv4 = parseIPv4(address.slice(separator));
    if (ipv4 === null) return null;
    address = `${address.slice(0, separator)}${(ipv4 >> 16n).toString(16)}:${(ipv4 & 0xffffn).toString(16)}`;
  }
  const halves = address.split('::');
  if (halves.length > 2) return null;
  const [left, right = []] = halves.map((half) => (half ? half.split(':') : []));
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const parts = [...left, ...Array(missing).fill('0'), ...right];
  if (!parts.every((part) => /^[0-9a-f]{1,4}$/.test(part))) return null;
  return parts.reduce((value, part) => (value << 16n) | BigInt(`0x${part}`), 0n);
};

/** An address as a number that can be compared. IPv4 inside IPv6 counts as IPv4. */
const parseIP = (text) => {
  const ipv4 = parseIPv4(text);
  if (ipv4 !== null) return { family: 4, value: ipv4 };
  const ipv6 = parseIPv6(text);
  if (ipv6 === null) return null;
  return (ipv6 >> 32n) === 0xffffn ? { family: 4, value: ipv6 & 0xffffffffn } : { family: 6, value: ipv6 };
};

const withoutReverse = (item) => String(item ?? '').trim().replace(/^!/, '');

/** Whether an entry of an IP list is a start-end range, not a CIDR or a list by name. */
export const isIPRange = (item) => {
  const text = withoutReverse(item);
  return text.includes('-') && !/^(?:geoip|ext|ext-ip):/i.test(text);
};

export const validateIPRangeMatch = (item) => {
  if (!isIPRange(item)) return '';
  const ends = withoutReverse(item).split('-').map((end) => end.trim());
  if (ends.length !== 2 || ends.includes('')) return 'IP ranges must use start-end.';
  const [start, end] = ends.map(parseIP);
  if (!start || !end) return 'IP ranges require two valid IP addresses.';
  if (start.family !== end.family) return 'IP range endpoints must use the same address family.';
  if (start.value > end.value) return 'IP range start must not be greater than its end.';
  return '';
};
