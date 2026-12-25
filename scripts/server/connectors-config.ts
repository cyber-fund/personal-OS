/** Shape of ~/.cyboslite/connectors.json (extra keys such as granola.mode are kept). */
export interface ConnectorsConfig {
  custom_connectors?: Record<string, { enabled?: boolean; [key: string]: unknown }>;
  builtin_mcps?: Record<string, unknown>;
}

/**
 * Merge the wizard's form into the saved config. The wizard starts with blank
 * fields every time, so a connector left blank means "unchanged", not "turn off".
 */
export function mergeConnectorsConfig(
  saved: ConnectorsConfig | null,
  form: ConnectorsConfig
): ConnectorsConfig {
  const custom = { ...saved?.custom_connectors };
  for (const [name, next] of Object.entries(form.custom_connectors ?? {})) {
    const enabled = Boolean(next.enabled || custom[name]?.enabled);
    custom[name] = { ...custom[name], ...next, enabled };
  }
  return {
    ...saved,
    ...form,
    custom_connectors: custom,
    builtin_mcps: { ...form.builtin_mcps, ...saved?.builtin_mcps },
  };
}
