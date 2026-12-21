import type { Challenge } from "../library";
import { domains } from "./domains";
import { patterns } from "./patterns";
import type { Task } from "./patterns";
import { cases as subscriptions } from "./subscriptions";
import { cases as ecommerce } from "./ecommerce";
import { cases as banking } from "./banking";
import { cases as education } from "./education";
import { cases as healthcare } from "./healthcare";
import { cases as softwareQa } from "./software-qa";

const cases = {
  subscriptions,
  ecommerce,
  banking,
  education,
  healthcare,
  "software-qa": softwareQa,
};
const sentenceCase = (title: string) => title[0].toUpperCase() + title.slice(1);

// Stable IDs are independent of display order, filters and copy changes.
// Append new exercises to the end of their section to preserve progress.
export const interviews: Challenge[] = domains.flatMap((domain) => {
  const custom = cases[domain.id];
  function section(
    topic: string,
    context: string,
    source: string,
    tasks: Task[],
  ): Challenge[] {
    const key = topic.toLowerCase().replace(/[^a-z]+/g, "-");
    return tasks.map(
      ([title, prompt, sql, hint, explanation, ordered], index) => ({
        id: `medium-${domain.id}-${key}-${index + 1}`,
        datasetId: domain.id,
        datasetVersion: 2,
        difficulty: "medium",
        title: sentenceCase(title),
        topic,
        context,
        prompt,
        hint,
        explanation,
        kind: topic === "Data changes" ? "write" : "read",
        reference:
          source + (source && !sql.startsWith(",") ? "\n" : "") + sql + ";",
        ordered,
      }),
    );
  }
  return [
    ...section("Business cases", "", "", custom.slice(0, 10)),
    ...patterns(domain).flatMap((args) => section(...args)),
    ...section(
      "Data changes",
      "Work on the isolated practice data. Include RETURNING in your statement.",
      "",
      custom.slice(10),
    ),
  ];
});

export function variations(challenge: Challenge) {
  const domain = domains.find((item) => item.id === challenge.datasetId);
  if (!domain) throw new Error("Unknown interview dataset.");
  return ["", domain.variation];
}
