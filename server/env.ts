import 'dotenv/config';

export const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 3000),
  APP_URL: process.env.APP_URL || 'http://localhost:3000',
  DB_HOST: process.env.DB_HOST || '127.0.0.1',
  DB_PORT: Number(process.env.DB_PORT || 3306),
  DB_USER: process.env.DB_USER || 'root',
  DB_PASSWORD: process.env.DB_PASSWORD || '',
  DB_NAME: process.env.DB_NAME || 'bintang_approval',
  JWT_SECRET: process.env.JWT_SECRET || 'ganti-dengan-secret-panjang',
  JWT_EXPIRES: process.env.JWT_EXPIRES || '7d',
  FONNTE_TOKEN: process.env.FONNTE_TOKEN || '',
  UPLOAD_DIR: process.env.UPLOAD_DIR || 'uploads',
};

if (env.NODE_ENV === 'production' && env.JWT_SECRET === 'ganti-dengan-secret-panjang') {
  console.warn('[PERINGATAN] JWT_SECRET masih default. Isi JWT_SECRET di file .env!');
}
