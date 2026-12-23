import { Schema } from "effect";

/** Providers the catalog compares, in the order the table starts with. */
export const ServiceProvider = Schema.Literals(["aws", "azure", "gcp", "oracle", "cloudflare"]);
export type ServiceProvider = typeof ServiceProvider.Type;

export const providerLabels: Readonly<Record<ServiceProvider, string>> = {
  aws: "AWS",
  azure: "Azure",
  gcp: "GCP",
  oracle: "Oracle",
  cloudflare: "Cloudflare",
};

/** What a provider without an equivalent service is listed as. */
export const UNAVAILABLE = "—";

/** One row: the equivalent service on each provider, `UNAVAILABLE` where there is none. */
export type ServiceMapping = Readonly<{
  category: string;
  categoryName: string;
  aws: string;
  awsUrl?: string;
  azure: string;
  azureUrl?: string;
  gcp: string;
  gcpUrl?: string;
  oracle: string;
  oracleUrl?: string;
  cloudflare: string;
  cloudflareUrl?: string;
  description: string;
}>;
