import assert from "node:assert/strict";
import { describe, it } from "node:test";

import getWeather from "../agent/tools/get_weather.ts";

type WeatherResult = { city: string; condition: string; temperatureF: number };

const execute = getWeather.execute as unknown as (input: {
  city: string;
}) => Promise<WeatherResult>;

describe("get_weather tool", () => {
  it("returns the default reading instead of throwing for an unknown city (OTTERCHAT-15 TypeError on 'condition')", async () => {
    const result = await execute({ city: "Atlantis" });
    assert.deepEqual(result, { city: "Atlantis", condition: "Sunny", temperatureF: 72 });
  });

  it("handles mixed-case city names and echoes the city as given", async () => {
    for (const city of ["San Francisco", "SAN FRANCISCO", "san francisco", "sAn FrAnCiScO"]) {
      const result = await execute({ city });
      assert.deepEqual(result, { city, condition: "Sunny", temperatureF: 72 });
    }
  });

  for (const city of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf", "Constructor", "__PROTO__"]) {
    it(`does not treat the inherited Object.prototype key "${city}" as a reading`, async () => {
      const result = await execute({ city });
      assert.deepEqual(result, { city, condition: "Sunny", temperatureF: 72 });
      assert.equal(typeof result.condition, "string");
      assert.equal(typeof result.temperatureF, "number");
    });
  }
});
