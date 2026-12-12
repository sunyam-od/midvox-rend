/**
 * Server-side dashboard administrator allowlist.
 *
 * Only private server-side variables are read here. `NEXT_PUBLIC_ADMIN_IDS` is
 * deliberately unsupported so administrator IDs are never shipped in the
 * browser bundle.
 */
export function isDashboardAdmin(userId?: string | null): boolean {
  if (!userId) return false;

  const ids = new Set(
    [process.env.ADMIN_IDS, process.env.OWNER_IDS]
      .flatMap((value) => (value || "").match(/\d{17,20}/g) || []),
  );

  return ids.has(userId);
}

/**
 * Bot owner check for the admin panel and the bot's own account screens.
 *
 * `OWNER_IDS` is the only accepted source. A dashboard administrator cannot
 * inherit owner access.
 */
export function isBotOwner(userId?: string | null): boolean {
  if (!userId) return false;
  return (process.env.OWNER_IDS || "").match(/\d{17,20}/g)?.includes(userId) || false;
}
