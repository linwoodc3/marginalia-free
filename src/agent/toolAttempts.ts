/** Bounds repeated failed calls. A fresh capability check or changed input permits another attempt. */
export class ToolAttempts {
  private failures = new Map<string, { count: number; message: string }>();
  blocked(key: string): string | null {
    const failure = this.failures.get(key);
    return failure && failure.count >= 2 ? `This identical action already failed twice and was not run again. Check capabilities or correct the prerequisite before retrying. Previous failure: ${failure.message}` : null;
  }
  failed(key: string, message: string): void {
    this.failures.set(key, { count: (this.failures.get(key)?.count ?? 0) + 1, message: message.slice(0, 2000) });
    if (this.failures.size > 128) this.failures.delete(this.failures.keys().next().value!);
  }
  succeeded(key: string): void { this.failures.delete(key); }
  clearScope(scope: string): void { for (const key of this.failures.keys()) if (key.startsWith(`${scope}\n`)) this.failures.delete(key); }
}
