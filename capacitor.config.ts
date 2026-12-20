import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vexxai.app',
  appName: 'VexX AI',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
