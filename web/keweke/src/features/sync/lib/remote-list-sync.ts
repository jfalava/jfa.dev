import { userListsSigningPayload } from "@jfa.dev/common/crypto";

import { ensureLocalIdentity, signLocalPayload } from "@/features/auth/lib/local-identity";
import type { LocalIdentity } from "@/features/auth/lib/local-identity";
import { getUserLists } from "@/features/auth/server/users";
import { saveRemoteLists } from "@/features/lists/lib/local-list-store";

const UNSIGNED_SIGNATURE = "unsigned-signature-placeholder";

export async function syncRemoteLists(identity?: LocalIdentity): Promise<boolean> {
  const currentIdentity = identity ?? (await ensureLocalIdentity());
  if (!currentIdentity?.remoteUsername) {
    return false;
  }

  try {
    const auth = {
      userId: currentIdentity.userId,
      deviceId: currentIdentity.deviceId,
      signature: UNSIGNED_SIGNATURE,
    };
    const signature = await signLocalPayload(
      userListsSigningPayload({ userId: auth.userId, deviceId: auth.deviceId }),
    );
    const result = await getUserLists({ data: { auth: { ...auth, signature } } });
    if (result.status !== "ok") {
      return false;
    }

    await saveRemoteLists(result.snapshots, result.missingListIds, result.ownedListIds);
    return true;
  } catch {
    return false;
  }
}
