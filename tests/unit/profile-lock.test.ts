import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { privacySettingsSchema } from "@/lib/validation/user";
import { toCurrentUser, toPublicUser } from "@/services/serializers";
import type { UserRecord } from "@/repositories/user.repository";

describe("Profile Lock Functionality", () => {
  it("validates profileLocked in privacySettingsSchema", () => {
    const validLock = privacySettingsSchema.safeParse({ profileLocked: true });
    expect(validLock.success).toBe(true);

    const validUnlock = privacySettingsSchema.safeParse({ profileLocked: false });
    expect(validUnlock.success).toBe(true);

    const empty = privacySettingsSchema.safeParse({});
    expect(empty.success).toBe(false);
  });

  it("serializes profileLocked correctly for toCurrentUser", () => {
    const mockUserLocked: UserRecord = {
      _id: new Types.ObjectId(),
      name: "John Doe",
      username: "johndoe",
      email: "john@example.com",
      createdAt: new Date(),
      updatedAt: new Date(),
      privacy: {
        profileLocked: true,
        discoverable: false,
        allowMessagesFrom: "everyone",
        showOnlineStatus: true,
      },
    };

    const currentUserLocked = toCurrentUser(mockUserLocked);
    expect(currentUserLocked.privacy.profileLocked).toBe(true);
    expect(currentUserLocked.privacy.discoverable).toBe(false);

    const mockUserUnlocked: UserRecord = {
      ...mockUserLocked,
      privacy: {
        profileLocked: false,
        discoverable: true,
        allowMessagesFrom: "everyone",
        showOnlineStatus: true,
      },
    };

    const currentUserUnlocked = toCurrentUser(mockUserUnlocked);
    expect(currentUserUnlocked.privacy.profileLocked).toBe(false);
    expect(currentUserUnlocked.privacy.discoverable).toBe(true);
  });

  it("serializes profileLocked correctly for toPublicUser", () => {
    const mockUser: UserRecord = {
      _id: new Types.ObjectId(),
      name: "Alice Smith",
      username: "alicesmith",
      email: "alice@example.com",
      createdAt: new Date(),
      updatedAt: new Date(),
      privacy: {
        profileLocked: true,
        discoverable: false,
        allowMessagesFrom: "everyone",
        showOnlineStatus: true,
      },
    };

    const publicLocked = toPublicUser(mockUser);
    expect(publicLocked.profileLocked).toBe(true);

    const publicRestricted = toPublicUser(mockUser, { restricted: true });
    expect(publicRestricted.profileLocked).toBe(true);
    expect(publicRestricted.restricted).toBe(true);

    const unlockedUser: UserRecord = {
      ...mockUser,
      privacy: {
        profileLocked: false,
        discoverable: true,
        allowMessagesFrom: "everyone",
        showOnlineStatus: true,
      },
    };

    const publicUnlocked = toPublicUser(unlockedUser);
    expect(publicUnlocked.profileLocked).toBe(false);
  });

  it("derives profileLocked when legacy discoverable is used", () => {
    const legacyUser: UserRecord = {
      _id: new Types.ObjectId(),
      name: "Bob",
      username: "bob",
      email: "bob@example.com",
      createdAt: new Date(),
      updatedAt: new Date(),
      privacy: {
        discoverable: false,
        allowMessagesFrom: "everyone",
        showOnlineStatus: true,
      },
    };

    const currentUser = toCurrentUser(legacyUser);
    expect(currentUser.privacy.profileLocked).toBe(true);

    const publicUser = toPublicUser(legacyUser);
    expect(publicUser.profileLocked).toBe(true);
  });
});
