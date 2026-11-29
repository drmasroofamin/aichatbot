export const PROFILES = ['lovelyresorts', 'sunriseai'];

export function resolveProfile(env = process.env) {
  const value = String(env.BOT_PROFILE ?? 'lovelyresorts').trim().toLowerCase();
  if (!PROFILES.includes(value)) {
    throw new Error(`Unknown BOT_PROFILE "${env.BOT_PROFILE}". Use lovelyresorts or sunriseai.`);
  }
  return value;
}
