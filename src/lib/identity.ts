export function identity(
  user: {
    id: string;
    email?: string;
    emailVerified?: boolean;
    name?: string;
  } | null,
  allowlist = "",
) {
  if (!user?.id || user.emailVerified !== true || !user.email?.trim())
    return null;
  const email = user.email.trim().toLowerCase();
  const admin = allowlist
    .split(",")
    .some((entry) => entry.trim().toLowerCase() === email);
  return { id: user.id, email, name: user.name || email.split("@")[0], admin };
}
