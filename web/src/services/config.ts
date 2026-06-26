function requireEnv(key: string): string {
  const value = import.meta.env[key];
  if (!value) throw new Error(`Missing required env var: ${key}`);
  return value as string;
}

export const BASE_URL = requireEnv("VITE_API_URL");
