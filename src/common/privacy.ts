import type { Profile } from "@prisma/client";

// Apply to every member-facing user projection, including nested feed authors.
export function publicUser<
  T extends { profile?: Profile | null; email?: string },
>(user: T): T {
  return {
    ...user,
    ...(user.email !== undefined && (!user.profile || user.profile.hideEmail)
      ? { email: undefined }
      : {}),
    profile: user.profile
      ? {
          ...user.profile,
          phone: user.profile.hidePhone ? null : user.profile.phone,
        }
      : null,
  };
}
