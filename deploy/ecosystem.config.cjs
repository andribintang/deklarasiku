// PM2: pm2 start deploy/ecosystem.config.cjs  (jalankan dari folder root aplikasi)
module.exports = {
  apps: [
    {
      name: 'bintang-approval',
      script: 'dist-server/index.js',
      cwd: __dirname + '/..',
      instances: 1, // antrean WA berjalan di proses ini, jangan dijadikan cluster
      env: { NODE_ENV: 'production' },
      max_memory_restart: '400M',
      time: true,
    },
  ],
};
