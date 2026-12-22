export type InfrastructureStage = "local" | "development" | "production";

export type WorkerDomain = {
  name: string;
  aliases?: Array<string>;
};

export type WorkerConfig = {
  name: string;
  compatibilityDate: string;
  workersDev: boolean;
  observability: boolean;
  domain?: string | WorkerDomain;
};

export type StageConfig = {
  stage: InfrastructureStage;
  countryBlocklistName?: string;
  workers: {
    site: WorkerConfig;
    redirects: WorkerConfig;
  };
};

const redirectAliases = [
  "jfalava.com",
  "www.jfalava.com",
  "cv.jfalava.eu",
  "www.jfalava.eu",
  "jfalava.ovh",
  "www.jfalava.ovh",
  "proyecto.jfalava.ovh",
  "downloads.jfalava.ovh",
  "jfa.ovh",
  "www.jfa.ovh",
  "links.jfa.ovh",
  "link-shortener.jfa.ovh",
  "cv.jfa.dev",
  "landing.jfa.dev",
  "www.jfa.dev",
  "links.jfa.dev",
  "link.jfa.dev",
  "hyperscalers.jfa.dev",
  "hyperscaler-services.jfa.dev",
];

function stageName(baseName: string, stage: InfrastructureStage): string {
  return stage === "production" ? baseName : `${baseName}-${stage}`;
}

function domainFor(
  stage: InfrastructureStage,
  domain: string | WorkerDomain,
): string | WorkerDomain | undefined {
  return stage === "production" ? domain : undefined;
}

function worker(
  baseName: string,
  stage: InfrastructureStage,
  options: Omit<WorkerConfig, "name" | "domain" | "workersDev"> & {
    domain?: string | WorkerDomain;
  },
): WorkerConfig {
  const result: WorkerConfig = {
    name: stageName(baseName, stage),
    compatibilityDate: options.compatibilityDate,
    workersDev: stage !== "production",
    observability: options.observability,
  };

  if (options.domain !== undefined) {
    result.domain = domainFor(stage, options.domain);
  }

  return result;
}

export function getStageConfig(stage: string | undefined): StageConfig {
  const normalizedStage: InfrastructureStage =
    stage === "local" || stage === "production" ? stage : "development";

  const redirectDomain: WorkerDomain = {
    name: "jfalava.eu",
    aliases: redirectAliases,
  };

  const config: StageConfig = {
    stage: normalizedStage,
    workers: {
      // The router's old name: the jfa.dev domain, the Workers Builds trigger and its
      // Deploy Hook belong to this Worker, so renaming it would lose them.
      site: worker("jfa-dev-router", normalizedStage, {
        compatibilityDate: "2026-08-14",
        observability: true,
        domain: "jfa.dev",
      }),
      redirects: worker("jfa-redirects", normalizedStage, {
        compatibilityDate: "2026-01-01",
        observability: true,
        domain: redirectDomain,
      }),
    },
  };
  if (normalizedStage === "production") {
    config.countryBlocklistName = "jfa-router-country-blocklist-prod";
  }
  return config;
}
