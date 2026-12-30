import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ammar.atlas',
  appName: 'ATLAS',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  android: {
    backgroundColor: '#F4F9FF',
  },
  ios: {
    backgroundColor: '#F4F9FF',
    contentInset: 'automatic',
  },
};

export default config;
