import { expect } from "chai";
import sinon from "sinon";
import * as configCtrl from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import * as diditClient from "controllers/didit/client";
import { DiditSessionStatus } from "controllers/didit/types_didit";
import { IdDocumentType, KycProvider, KycStepStatus } from "models/kyc/kyc.types";
import { stubConfigDefaults } from "test/helpers/stubs";
import { getIdentityProviderHandler } from "./index";

describe("Identity provider selection", () => {
  it("should default to Didit when ACTIVE_IDENTITY_PROVIDER is not set", async () => {
    const { string } = stubConfigDefaults();

    const { provider } = await getIdentityProviderHandler();

    expect(provider).to.equal(KycProvider.DIDIT);
    expect(string.firstCall.args).to.deep.equal([
      ConfigKeys.ACTIVE_IDENTITY_PROVIDER,
      KycProvider.DIDIT,
    ]);
  });

  it("should map the Didit session to the provider-neutral shape with a KYC step status", async () => {
    stubConfigDefaults();
    sinon.stub(diditClient, "startDiditSession").resolves({
      session_id: "session-1",
      session_token: "tok123456789",
      url: "https://verify.didit.me/session/tok123456789",
      status: DiditSessionStatus.NOT_STARTED,
    });

    const { handler } = await getIdentityProviderHandler();
    const session = await handler.startSession({
      userId: "user-1",
      docType: IdDocumentType.NATIONAL_ID,
    });

    expect(session).to.deep.equal({
      sessionId: "session-1",
      sessionToken: "tok123456789",
      url: "https://verify.didit.me/session/tok123456789",
      status: KycStepStatus.IN_PROGRESS,
    });
  });

  it("should refuse a provider with no registered handler", async () => {
    sinon.stub(configCtrl, "getStringConfig").resolves("UNKNOWN");

    const err = await getIdentityProviderHandler().catch((e) => e);

    expect(err.statusCode).to.equal(500);
    expect(err.message).to.equal("Unsupported identity provider: UNKNOWN");
  });
});
