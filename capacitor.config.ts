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
    backgroundColor: '#F6FBF8',
  },
  ios: {
    backgroundColor: '#F6FBF8',
    contentInset: 'automatic',
  },
};

export default config;
