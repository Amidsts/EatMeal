import { expect } from "chai";
import Joi from "joi";
import { RouteError } from "configs/errors";
import { validateInput } from "./validateInput";
import { fakeNext, fakeReq, fakeRes } from "test/helpers/express";

const schema = Joi.object({ email: Joi.string().email().lowercase().required() });

describe("validateInput() validates and normalises request input against a Joi schema", () => {
  it("should replace req.body with the normalised value and call next() when the body is valid", () => {
    const req = fakeReq({ body: { email: "A@B.co" } });
    const next = fakeNext();

    validateInput(schema)(req, fakeRes(), next);

    expect(next.calledOnceWithExactly()).to.equal(true);
    expect(req.body).to.deep.equal({ email: "a@b.co" });
  });

  it("should pass a 400 RouteError with an unquoted message to next() when the body is invalid", () => {
    const next = fakeNext();

    validateInput(schema)(fakeReq({ body: {} }), fakeRes(), next);

    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(400);
    expect(err.message).to.equal("email is required");
  });

  it("should validate req.params or req.query instead of the body when that source is given", () => {
    const req = fakeReq({ params: { email: "A@B.co" }, query: { email: "x" } });
    const next = fakeNext();

    validateInput(schema, "params")(req, fakeRes(), next);
    validateInput(schema, "query")(req, fakeRes(), next);

    expect(next.firstCall.args).to.deep.equal([]);
    expect(req.params).to.deep.equal({ email: "a@b.co" });
    const err = next.secondCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(400);
    expect(err.message).to.equal("email must be a valid email");
    expect(req.query).to.deep.equal({ email: "x" });
  });
});
