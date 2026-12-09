export interface PhasorCapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  backgroundColor: string;
  server: {
    androidScheme: 'https' | 'http';
    iosScheme: string;
  };
  ios: {
    contentInset: 'automatic' | 'always' | 'never';
    scheme: string;
  };
  android: {
    allowMixedContent: boolean;
  };
  plugins: {
    PushNotifications: {
      presentationOptions: string[];
    };
  };
}

const config: PhasorCapacitorConfig = {
  appId: 'dev.phasor.mobile',
  appName: 'Phasor',
  webDir: '../web/dist',
  backgroundColor: '#F5F6F8',
  server: {
    androidScheme: 'https',
    iosScheme: 'phasor'
  },
  ios: {
    contentInset: 'automatic',
    scheme: 'Phasor'
  },
  android: {
    allowMixedContent: true
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert']
    }
  }
};

export default config;
