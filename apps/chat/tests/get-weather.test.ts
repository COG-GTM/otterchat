import assert from "node:assert/strict";
import { describe, it } from "node:test";

import getWeather from "../agent/tools/get_weather.ts";

const ctx = {} as Parameters<typeof getWeather.execute>[1];

describe("get_weather tool", () => {
  it("returns a reading for Paris instead of throwing on an undefined reading (OTTERCHAT-15)", async () => {
    const result = await getWeather.execute({ city: "Paris" }, ctx);
    assert.deepEqual(result, { city: "Paris", condition: "Sunny", temperatureF: 72 });
  });

  it("falls back to the default reading for a city with no stored reading", async () => {
    const result = await getWeather.execute({ city: "Nowhere-ville" }, ctx);
    assert.equal(result.city, "Nowhere-ville");
    assert.equal(typeof result.condition, "string");
    assert.equal(typeof result.temperatureF, "number");
  });

  it("falls back to the default reading for Object.prototype keys like constructor and __proto__", async () => {
    for (const city of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      assert.deepEqual(await getWeather.execute({ city }, ctx), { city, condition: "Sunny", temperatureF: 72 });
    }
  });

  it("handles mixed-case city names without throwing", async () => {
    await assert.doesNotReject(async () => getWeather.execute({ city: "nEw YoRk" }, ctx));
  });
});
