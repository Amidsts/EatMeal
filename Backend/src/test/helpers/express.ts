import sinon from "sinon";
import { Request, Response } from "express";

export function fakeReq(overrides: Record<string, unknown> = {}): Request {
  return { headers: {}, body: {}, params: {}, query: {}, ...overrides } as unknown as Request;
}

export function fakeRes(): Response {
  return {} as Response;
}

export function fakeNext() {
  return sinon.stub();
}
