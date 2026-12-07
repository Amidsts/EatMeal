import sinon, { SinonStub } from "sinon";
import { AppDataSource } from "models/datasource";

export type FakeQueryBuilder = {
  update: SinonStub;
  set: SinonStub;
  where: SinonStub;
  andWhere: SinonStub;
  returning: SinonStub;
  setLock: SinonStub;
  select: SinonStub;
  delete: SinonStub;
  execute: SinonStub;
  getOne: SinonStub;
};

export function fakeQueryBuilder(
  overrides: Partial<{ execute: unknown; getOne: unknown }> = {},
): FakeQueryBuilder {
  const qb = {} as FakeQueryBuilder;
  for (const method of [
    "update",
    "set",
    "where",
    "andWhere",
    "returning",
    "setLock",
    "select",
    "delete",
  ] as const) {
    qb[method] = sinon.stub().returns(qb);
  }
  qb.execute = sinon.stub().resolves(overrides.execute ?? { raw: [] });
  qb.getOne = sinon.stub().resolves(overrides.getOne ?? null);
  return qb;
}

export type FakeRepo = {
  update: SinonStub;
  insert: SinonStub;
  save: SinonStub;
  findOne: SinonStub;
  findOneBy: SinonStub;
  createQueryBuilder: SinonStub;
  queryBuilder: FakeQueryBuilder;
};

export function fakeRepo(queryBuilder = fakeQueryBuilder()): FakeRepo {
  return {
    update: sinon.stub().resolves({ affected: 1, raw: [] }),
    insert: sinon.stub().resolves({ identifiers: [], raw: [] }),
    save: sinon.stub().callsFake(async (entity) => entity),
    findOne: sinon.stub().resolves(null),
    findOneBy: sinon.stub().resolves(null),
    createQueryBuilder: sinon.stub().returns(queryBuilder),
    queryBuilder,
  };
}

/** Manager whose getRepository(Entity) returns the repo registered for it. */
export function fakeManager(repos: Map<unknown, FakeRepo>) {
  return {
    getRepository: sinon.stub().callsFake((entity: unknown) => {
      const repo = repos.get(entity);
      if (!repo) throw new Error(`no fake repo for ${String(entity)}`);
      return repo;
    }),
  };
}

/** Runs AppDataSource.transaction callbacks against the given manager. */
export function stubTransaction(manager: unknown): SinonStub {
  return sinon
    .stub(AppDataSource, "transaction")
    .callsFake(async (cb: any) => cb(manager)) as unknown as SinonStub;
}
