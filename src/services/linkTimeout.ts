import { t } from '../i18n/t';
/** Bound a slow mount lookup without scheduling any later opening action. */
export async function withLinkTimeout<T>(operation: Promise<T>, milliseconds = 10000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(t('The location did not respond. Check the network connection or mounted drive, then try again.'))), milliseconds);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}
