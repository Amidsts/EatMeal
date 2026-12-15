import { IdentityProviderHandler } from "controllers/kyc/types_kyc";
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
