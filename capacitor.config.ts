import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fplataform.app',
  appName: 'Fplataform',
  webDir: 'dist',
  server: {
    // Aponta para a aplicação publicada na Vercel para manter o APK sempre atualizado
    url: 'https://art-plataform.vercel.app',
    cleartext: false,
    allowNavigation: [
      'art-plataform.vercel.app',
      '*.vercel.app',
      'gahbkrpaciafkdmtrcba.supabase.co',
      '*.mercadopago.com',
      '*.mercadopago.com.br',
      '*.mercadolibre.com',
    ],
  },
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
