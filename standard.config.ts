import { defineStandard } from "@jfalava/ts-standard";

// Where this repo differs from the standard; STANDARD.md lists the exception too.
export default defineStandard({
  // `bun run build`, so that a branch that only breaks the build fails before it is merged.
  ci: { jobs: ["build"] },
  exceptions: [
    {
      rule: "pins/exact",
      where: "web/docs",
      why: "`!web/docs` keeps the old docs' source out of the workspace, so nothing installs what it names. ts-standard 0.7.0 checks it all the same.",
    },
  ],
});
