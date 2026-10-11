"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Small "+ Add" button that auto-places a course into the plan. */
export default function AddCourseButton({ code }: { code: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  return (
    <button
      className={`chip ml-auto shrink-0 border-2 ${state === "done" ? "border-[#9fdcb1] bg-[#e5f7ea] text-[#22703c]" : state === "error" ? "border-[#ffb0a8] bg-[#ffe7e5] text-[#a8352a]" : "border-line bg-white text-accent hover:border-accent"}`}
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
      {state === "busy" ? "…" : state === "done" ? "Added ✓" : state === "error" ? "No room" : "+ Add"}
    </button>
  );
}
