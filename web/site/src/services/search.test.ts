import { describe, expect, test } from "bun:test";

import type { ServiceMapping } from "./catalog.ts";
import {
  buildServiceSearchIndex,
  getProviderFromSearchQuery,
  searchServiceIndex,
} from "./search.ts";

function createService(overrides: Partial<ServiceMapping>): ServiceMapping {
  return {
    category: "compute",
    categoryName: "Compute",
    aws: "Amazon EC2",
    azure: "Azure Virtual Machines",
    gcp: "Compute Engine",
    oracle: "Compute",
    cloudflare: "Workers",
    description: "Virtual machines",
    ...overrides,
  };
}

const searchServices = (services: ReadonlyArray<ServiceMapping>, query: string) =>
  searchServiceIndex(buildServiceSearchIndex(services), query);

describe("service search", () => {
  test("recognizes exact provider filters for the compact table view", () => {
    expect(getProviderFromSearchQuery("provider:AWS")).toBe("aws");
    expect(getProviderFromSearchQuery("provider:Azure")).toBe("azure");
    expect(getProviderFromSearchQuery("provider:aws services")).toBeUndefined();
  });

  test("finds category results when the query contains a typo", () => {
    const services = [
      createService({
        category: "storage",
        categoryName: "Storage",
        aws: "Amazon S3",
        description: "Object storage",
      }),
      createService({ aws: "Amazon EC2" }),
    ];

    expect(searchServices(services, "sroage").map(({ service }) => service.aws)).toEqual([
      "Amazon S3",
    ]);
  });

  test("keeps exact matches ahead of fuzzy matches", () => {
    const services = [
      createService({ aws: "Stroage Archive" }),
      createService({ aws: "Storage", category: "database" }),
    ];

    expect(searchServices(services, "storage").map(({ service }) => service.aws)).toEqual([
      "Storage",
      "Stroage Archive",
    ]);
  });

  test("applies fuzzy matching within a search scope", () => {
    const services = [
      createService({
        category: "storage",
        categoryName: "Storage",
        aws: "Amazon S3",
      }),
      createService({ aws: "Storage Gateway" }),
    ];

    expect(searchServices(services, "category:sroage").map(({ service }) => service.aws)).toEqual([
      "Amazon S3",
    ]);
  });

  test("finds a renamed service by the name it used to have", () => {
    const services = [
      createService({ aws: "SageMaker Feature Store", gcp: "Gemini platform (Feature Store)" }),
      createService({ aws: "Stroage Archive" }),
    ];

    expect(
      searchServices(services, "vertex ai feature store").map(({ service }) => service.aws),
    ).toEqual(["SageMaker Feature Store"]);
    expect(searchServices(services, "gemini platform").map(({ service }) => service.aws)).toEqual([
      "SageMaker Feature Store",
    ]);
  });
});
