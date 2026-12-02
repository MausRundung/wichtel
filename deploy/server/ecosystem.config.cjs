module.exports = {
  apps: [
    {
      name: 'wichtel-api',
      cwd: __dirname,
      script: 'server.mjs',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 20,
      restart_delay: 3000,
      max_memory_restart: '300M',
      kill_timeout: 8000,
      node_args: '--enable-source-maps',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
