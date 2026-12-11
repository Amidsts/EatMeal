import { IdentityProviderHandler } from "controllers/identityProviders/types_identityProviders";
import { startDiditSession } from "./client";
import { DIDIT_SESSION_STATUS } from "./types_didit";

export const handleDidit: IdentityProviderHandler = {
  startSession: async (params) => {
    const session = await startDiditSession(params);
    return {
      sessionId: session.session_id,
      url: session.url,
      sessionToken: session.session_token,
      status: DIDIT_SESSION_STATUS[session.status],
    };
  },
};
