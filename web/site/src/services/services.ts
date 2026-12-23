import { ServiceProvider, UNAVAILABLE } from "./catalog.ts";
import type { ServiceMapping } from "./catalog.ts";
import accountManagement from "./data/account-management.json";
import aiServices from "./data/ai-services.json";
import bigData from "./data/big-data.json";
import businessIntelligence from "./data/business-intelligence.json";
import communication from "./data/communication.json";
import compute from "./data/compute.json";
import containers from "./data/containers.json";
import dataGovernance from "./data/data-governance.json";
import dataIntegration from "./data/data-integration.json";
import dataLake from "./data/data-lake.json";
import dataMigration from "./data/data-migration.json";
import dataWarehouse from "./data/data-warehouse.json";
import database from "./data/database.json";
import generativeAi from "./data/generative-ai.json";
import governance from "./data/governance.json";
import infrastructure from "./data/infrastructure.json";
import iot from "./data/iot.json";
import machineLearning from "./data/machine-learning.json";
import messaging from "./data/messaging.json";
import monitoring from "./data/monitoring.json";
import networking from "./data/networking.json";
import security from "./data/security.json";
import similar from "./data/similar.json";
import storage from "./data/storage.json";
import { buildServiceSearchIndex, searchServiceIndex } from "./search.ts";

/** The whole catalog, in the table's order. */
export const services: ReadonlyArray<ServiceMapping> = [
  ...accountManagement,
  ...aiServices,
  ...bigData,
  ...businessIntelligence,
  ...communication,
  ...compute,
  ...containers,
  ...dataGovernance,
  ...dataIntegration,
  ...dataLake,
  ...dataMigration,
  ...dataWarehouse,
  ...database,
  ...generativeAi,
  ...governance,
  ...infrastructure,
  ...iot,
  ...machineLearning,
  ...messaging,
  ...monitoring,
  ...networking,
  ...security,
  ...similar,
  ...storage,
];

/** Every category's name, in the table's order. */
export const categoryNames: ReadonlyArray<string> = [
  ...new Set(services.map((service) => service.categoryName)),
];

const searchIndex = buildServiceSearchIndex(services);

/** The rows matching `q`, best first, or the whole catalog without one; `category` narrows both. */
export const findServices = (q: string, category?: string): ReadonlyArray<ServiceMapping> =>
  searchServiceIndex(searchIndex, q)
    .map(({ service }) => service)
    .filter((service) => category === undefined || service.categoryName === category);

/** The catalog gives its rows no id, and their names repeat, so a row's place is its key. */
const rowIds = new Map(services.map((service, index) => [service, String(index)]));
export const rowIdOf = (service: ServiceMapping): string =>
  rowIds.get(service) ?? service.description;

/** A row's service on each provider that has one, in the catalog's order. */
export const namesOf = (service: ServiceMapping): ReadonlyArray<string> =>
  ServiceProvider.literals
    .map((provider) => service[provider])
    .filter((name) => name !== UNAVAILABLE);
