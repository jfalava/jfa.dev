import merge from "@jfalava/ui-brand/tailwind-merge.json" with { type: "json" };
import { createCn } from "cn/config";

/** Class merging that knows the brand's custom font sizes, so text-kbd is not a color. */
export const cn = createCn(merge);
