import type { InstallableRuntime } from './runtimeInstall';

import { t } from '../i18n/t';
/** Public editions link to vendor download pages; they never install programs. */
export function installRuntime(_kind: InstallableRuntime, _onLine: (line: string) => void = () => {}): Promise<void> {
  return Promise.reject(new Error(t('Install the runtime from its official website, then check again in Marginalia.')));
}
