Object.assign(process.env, {
  NODE_ENV: "test", APP_URL: "http://localhost:3000", BETTER_AUTH_SECRET: "t".repeat(40), APP_SECRET: "s".repeat(40), CRON_SECRET: "c".repeat(20), EMAIL_PROVIDER: "file", STORAGE_DRIVER: "local",
  DATABASE_URL: process.env.DATABASE_URL ?? "postgres://loopwise:loopwise@127.0.0.1:5433/loopwise_test",
});
