"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Small "Add" button that auto-places a course into the plan. */
export default function AddCourseButton({ code, label = "Add" }: { code: string; label?: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const cls =
    state === "done" ? "border-ok/30 text-ok" : state === "error" ? "border-bad/30 text-bad" : "border-line text-accent-text hover:bg-surface-2";
  return (
    <button
      className={`ml-auto shrink-0 rounded border px-2 py-0.5 text-xs font-medium ${cls}`}
      disabled={state === "busy" || state === "done"}
      title={msg}
      onClick={async () => {
        setState("busy");
        const res = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "add", code }) });
        const data = await res.json();
        setMsg(data.result?.message ?? "");
        setState(data.result?.ok ? "done" : "error");
        if (data.result?.ok) router.refresh();
      }}
    >
      {state === "busy" ? "Adding…" : state === "done" ? "Added" : state === "error" ? "No room" : label}
    </button>
  );
}
