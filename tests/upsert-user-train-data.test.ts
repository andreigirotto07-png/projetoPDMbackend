import { beforeEach, describe, expect, it, vi } from "vitest";

const { userUpdateMany } = vi.hoisted(() => ({
  userUpdateMany: vi.fn(),
}));

vi.mock("../src/lib/db.js", () => ({
  prisma: {
    user: {
      updateMany: userUpdateMany,
    },
  },
}));

import { NotFoundError } from "../src/errors/index.js";
import { UpsertUserTrainData } from "../src/usecases/UpsertUserTrainData.js";

const input = {
  userId: "user-1",
  weightInGrams: 82500,
  heightInCentimeters: 175,
  age: 28,
  bodyFatPercentage: 18,
};

describe("UpsertUserTrainData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves the train data and returns the same values", async () => {
    userUpdateMany.mockResolvedValue({ count: 1 });

    const result = await new UpsertUserTrainData().execute(input);

    expect(result).toEqual(input);
    expect(userUpdateMany).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: {
        weightInGrams: 82500,
        heightInCentimeters: 175,
        age: 28,
        bodyFatPercentage: 18,
      },
    });
  });

  it("throws NotFoundError when the user does not exist", async () => {
    userUpdateMany.mockResolvedValue({ count: 0 });

    await expect(
      new UpsertUserTrainData().execute(input),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
