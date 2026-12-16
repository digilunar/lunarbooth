import { electronPlatform } from './electron.js';
import { capacitorPlatform } from './capacitor.js';
import { webPlatform } from './web.js';

export const platform = window.boothNative
  ? electronPlatform
  : window.Capacitor?.isNativePlatform?.()
    ? capacitorPlatform
    : webPlatform;
