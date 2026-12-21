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
