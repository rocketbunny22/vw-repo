// Per-server bounded cache. Callers still check access and record versions before reuse.
export class ByteCache<T> {
  private readonly entries = new Map<string, { value: T; bytes: number; expires: number }>();
  private used = 0;

  constructor(private readonly limit: number, private readonly ttl: number) {}

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    if (entry.expires <= Date.now()) {
      this.delete(key);
      return;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T, bytes: number) {
    this.delete(key);
    if (bytes <= 0 || bytes > this.limit) return;
    while (this.used + bytes > this.limit || this.entries.size >= 1024) {
      this.delete(this.entries.keys().next().value!);
    }
    this.entries.set(key, { value, bytes, expires: Date.now() + this.ttl });
    this.used += bytes;
  }

  delete(key: string) {
    const entry = this.entries.get(key);
    if (entry) this.used -= entry.bytes;
    this.entries.delete(key);
  }
}
