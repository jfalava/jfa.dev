import { defineStandard } from "@jfalava/ts-standard";

// Where this repo differs from the standard; STANDARD.md lists the exception too.
export default defineStandard({
  exceptions: [
    {
      rule: "pins/exact",
      where: "web/docs",
      why: "`!web/docs` keeps the old docs' source out of the workspace, so nothing installs what it names. ts-standard 0.7.0 checks it all the same.",
    },
  ],
});
