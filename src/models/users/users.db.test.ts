import { expect } from "chai";
import { UserEntity } from "models/users/users.entity";
import { AppDataSource } from "models/datasource";

describe("users table", () => {
  it("should generate a text uuid id on insert and return it from save", async () => {
    const user = await UserEntity.createUser({
      email: "ada@example.com",
      firstName: "Ada",
      lastName: "Obi",
      phoneNumber: "+2348000000001",
    });

    expect(user.id).to.match(/^[0-9a-f-]{36}$/);
    const [column] = await AppDataSource.query(
      `SELECT data_type FROM information_schema.columns WHERE table_name = 'users' AND column_name = 'id'`,
    );
    expect(column.data_type).to.equal("text");
  });
});
