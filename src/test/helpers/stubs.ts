import sinon from "sinon";
import * as configCtrl from "controllers/config";
import { redisClient } from "configs/redis";

export function stubConfigDefaults() {
  const passThrough = async (_key: string, defaultValue?: unknown) => defaultValue;
  return {
    number: sinon.stub(configCtrl, "getNumberConfig").callsFake(passThrough as any),
    boolean: sinon.stub(configCtrl, "getBooleanConfig").callsFake(passThrough as any),
    array: sinon.stub(configCtrl, "getArrayConfig").callsFake(passThrough as any),
    string: sinon.stub(configCtrl, "getStringConfig").callsFake(passThrough as any),
  };
}

export function fakeRedisChain(results: unknown[] = []) {
  const chain: Record<string, sinon.SinonStub> = {};
  for (const method of ["set", "del", "hset", "expire", "hincrby", "ttl"]) {
    chain[method] = sinon.stub().returns(chain);
  }
  chain.exec = sinon.stub().resolves(results);
  return chain;
}

export function stubRedisPipeline(results: unknown[] = []) {
  const chain = fakeRedisChain(results);
  sinon.stub(redisClient, "pipeline").returns(chain as any);
  return chain;
}
