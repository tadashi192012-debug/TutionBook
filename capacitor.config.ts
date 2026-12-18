import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.recult.tuition',
  appName: 'TuitionBook',
  webDir: 'dist',
  android: {
    // The app is fully offline-first; no cleartext traffic is needed.
    allowMixedContent: false,
  },
};

export default config;
