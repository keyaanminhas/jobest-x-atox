"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { openJudgeDemo } from "@/lib/api";
import { getJudgeDemoToken } from "@/lib/session";

export default function JudgeDemoPage() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const enter = getJudgeDemoToken() ? Promise.resolve() : openJudgeDemo();
    void enter.then(() => router.replace("/jobs")).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Could not start the demo.");
    });
  }, [router]);

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-6">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8">
        <p className="text-sm font-semibold text-accent">Jobest / Judge Demo</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Opening your demo workspace</h1>
        <p className="mt-3 text-sm text-slate-600" role={error ? "alert" : "status"}>
          {error || "Preparing sample postings, fictional resumes, and example reports."}
        </p>
        {error && <Link href="/auth/login" className="mt-4 inline-block text-sm font-semibold text-accent">Back to sign in</Link>}
      </section>
    </main>
  );
}
