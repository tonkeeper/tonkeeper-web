import * as osLocale from 'os-locale';
import resources from '@tonkeeper/locales/dist/i18n/resources.json';

const locale = osLocale.osLocaleSync();
const all = resources as unknown as Record<string, (typeof resources)['en']>;

const forLocale = (value: string) =>
    (all[value] ?? all[value.slice(0, 2)] ?? resources.en).translation;

export const translation = forLocale(locale);

/** The strings of the app's own language, which can differ from the system's. */
export const translationFor = (appLocale: string | undefined) =>
    appLocale ? forLocale(appLocale) : translation;
