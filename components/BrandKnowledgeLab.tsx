"use client";

// "What you offer" on sample data, for checking two states in the browser without an account
// (app/dev/brand-lab, development only): a list read from another website than the brand's, and a save refused
// because the account has moved to another workspace (lib/workspacePin.ts).
import { useEffect, useState } from "react";
import BrandKnowledge from "@/components/BrandKnowledge";
import { workspaceChangedCopy } from "@/lib/workspacePin";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export default function BrandKnowledgeLab({ moved }: { moved: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (!url.includes("/api/brand/knowledge")) return real(input, init);
      if ((init?.method ?? "GET") !== "GET") return moved ? json({ error: workspaceChangedCopy("Socia"), code: "workspace_changed" }, 409) : json({ knowledge: null });
      return json({
        canEdit: true, workspace: "lab-workspace", website: "https://sociaos.com/",
        knowledge: {
          summary: "A family pizzeria serving wood-fired pizza.",
          offerings: [{ name: "Margherita", detail: "Tomato, mozzarella, basil" }, { name: "Catering", detail: "Trays for 10 to 100 people" }],
          facts: ["Open Tuesday to Sunday, 11am to 9pm"],
          source: { url: "https://salvopizza.com/", pages: ["https://salvopizza.com/", "https://salvopizza.com/menu"], at: "2026-11-24T22:18:25Z" },
          updatedAt: "2026-11-24T22:18:25Z",
        },
      });
    };
    setReady(true);
    return () => { window.fetch = real; };
  }, [moved]);
  return ready ? <BrandKnowledge /> : null;
}
