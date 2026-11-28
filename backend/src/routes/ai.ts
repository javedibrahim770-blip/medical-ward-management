import { Hono } from "hono";
import { requireAuth, type AppEnv } from "../auth";
import { getPatientsCollection } from "../patients";

// @cf/meta/llama-3.1-8b-instruct was deprecated by Cloudflare on 2026-05-30.
// Llama 4 Scout is the current Meta instruct model available on Workers AI.
const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

type WardStats = {
  scope: string;
  totalPatients: number;
  admitted: number;
  discharged: number;
  wards: { ward: string; admitted: number }[];
  treatments: { scheduled: number; given: number; cancelled: number };
};

/** Reads a possible text answer from the Workers AI response without trusting its shape. */
function extractAiText(result: unknown): string | null {
  if (typeof result === "string") return result.trim() || null;

  if (result && typeof result === "object") {
    const value = (result as { response?: unknown }).response;
    if (typeof value === "string") return value.trim() || null;
  }

  return null;
}

/** Deterministic summary used when AI is absent, fails, or there is nothing to summarise. */
function buildFallbackSummary(stats: WardStats): string {
  if (stats.totalPatients === 0) {
    return stats.scope === "all wards"
      ? "No patients are currently recorded in the system."
      : `No patients are currently recorded in ${stats.scope}.`;
  }

  const busiest = stats.wards[0];
  const busiestText = busiest
    ? ` ${busiest.ward} has the highest admitted count (${busiest.admitted}).`
    : "";

  return (
    `${stats.scope === "all wards" ? "Across all wards" : `In ${stats.scope}`}, ` +
    `${stats.totalPatients} patient record(s) are recorded: ` +
    `${stats.admitted} admitted and ${stats.discharged} discharged. ` +
    `Treatment chart: ${stats.treatments.scheduled} scheduled, ` +
    `${stats.treatments.given} given, ${stats.treatments.cancelled} cancelled.` +
    busiestText
  );
}

const ai = new Hono<AppEnv>();

/**
 * POST /api/ai/ward-summary
 *
 * Body (all optional): { "ward": "Ward A" }
 *
 * Uses Cloudflare Workers AI when the [ai] binding exists. Locally there is
 * no binding, so a rule-based summary is returned instead. Empty or malformed
 * input is tolerated, and an AI failure never becomes a 500.
 */
ai.post("/ward-summary", requireAuth, async (c) => {
  // Be forgiving: an empty body or malformed JSON simply means "all wards".
  let body: unknown = null;
  try {
    body = await c.req.json();
  } catch {
    body = null;
  }

  let ward: string | undefined;
  if (body && typeof body === "object") {
    const candidate = (body as { ward?: unknown }).ward;
    if (typeof candidate === "string" && candidate.trim() !== "") {
      ward = candidate.trim().slice(0, 50);
    }
  }

  const patients = await getPatientsCollection(c.get("mongo").db);
  const rows = await patients
    .find(ward ? { ward } : {}, {
      projection: {
        ward: 1,
        status: 1,
        treatments: 1,
      },
    })
    .limit(500)
    .toArray();

  const admitted = rows.filter((patient) => patient.status === "admitted").length;
  const wardCounts = new Map<string, number>();
  const treatmentCounts = { scheduled: 0, given: 0, cancelled: 0 };

  for (const patient of rows) {
    if (patient.status === "admitted") {
      wardCounts.set(patient.ward, (wardCounts.get(patient.ward) ?? 0) + 1);
    }
    for (const treatment of patient.treatments) {
      if (treatment.status in treatmentCounts) {
        treatmentCounts[treatment.status] += 1;
      }
    }
  }

  const stats: WardStats = {
    scope: ward ?? "all wards",
    totalPatients: rows.length,
    admitted,
    discharged: rows.length - admitted,
    wards: [...wardCounts.entries()]
      .map(([name, count]) => ({ ward: name, admitted: count }))
      .sort((a, b) => b.admitted - a.admitted),
    treatments: treatmentCounts,
  };

  // No patients: skip the model entirely and answer from the data we have.
  if (stats.totalPatients === 0) {
    return c.json({
      summary: buildFallbackSummary(stats),
      source: "fallback",
      notice: "No patient data to summarise.",
      stats,
      generatedAt: new Date().toISOString(),
    });
  }

  let summary: string | null = null;

  if (c.env.AI) {
    try {
      const result = await c.env.AI.run(MODEL, {
        messages: [
          {
            role: "system",
            content:
              "You write short handover summaries for hospital ward staff. " +
              "Use only the aggregate statistics provided. Never invent patient details, " +
              "names, diagnoses or medical advice. Answer in 3 to 5 plain sentences.",
          },
          {
            role: "user",
            content: `Ward statistics: ${JSON.stringify(stats)}`,
          },
        ],
        max_tokens: 300,
      });

      summary = extractAiText(result);
    } catch (error) {
      // AI is optional. A failure here must never take the API down.
      console.error("Workers AI ward summary failed:", error);
    }
  }

  const source = summary ? "ai" : "fallback";

  return c.json({
    summary: summary ?? buildFallbackSummary(stats),
    source,
    model: source === "ai" ? MODEL : null,
    notice:
      source === "fallback"
        ? c.env.AI
          ? "AI was unavailable; showing a rule-based summary."
          : "AI binding is not configured locally; showing a rule-based summary."
        : null,
    stats,
    generatedAt: new Date().toISOString(),
  });
});

export default ai;
