/** Probe a few models without treating one model's failure as provider failure. */
export async function probeProviderModels(
  models: readonly string[],
  test: (model: string) => Promise<{ ok: boolean; message: string }>,
  preferred?: string,
): Promise<{ model?: string; failures: { model: string; message: string }[] }> {
  const candidates = [...new Set(preferred && models.includes(preferred) ? [preferred, ...models] : models)].slice(0, 3);
  const failures: { model: string; message: string }[] = [];
  for (const model of candidates) {
    try {
      const result = await test(model);
      if (result.ok) return { model, failures };
      failures.push({ model, message: result.message });
    } catch (error) {
      failures.push({ model, message: error instanceof Error ? error.message : String(error) });
    }
  }
  return { failures };
}
