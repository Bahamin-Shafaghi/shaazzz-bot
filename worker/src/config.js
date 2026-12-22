export function missingSettings(env) {
  const missing = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_ADMIN_GROUP_ID", "WEBHOOK_SECRET"].filter((name) => !env[name]);
  if (!env.DATA) missing.push("DATA (KV binding)");
  return missing;
}
