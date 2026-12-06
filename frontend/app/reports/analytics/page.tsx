"use client";

import { AppShell } from "@/components/app-shell";
import { listAllCandidates, listJobPostings, listReports } from "@/lib/api";
import type { CandidateListItem, CandidateReportListItem, JobPostingRecord } from "@/lib/types";
import { ArrowDownToLine, ArrowRight, CalendarDays, FileCheck2, Layers, Search, Target, Users } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

const dayMs = 86_400_000;
const dateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const colors = ["bg-indigo-600", "bg-blue-500", "bg-teal-600", "bg-amber-500", "bg-slate-400"];
const metricIcons = [Users, FileCheck2, Layers, Target];
const control = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";
const scoreBands = [
  { label: "0–49", min: 0, max: 50 },
  { label: "50–64", min: 50, max: 65 },
  { label: "65–74", min: 65, max: 75 },
  { label: "75–89", min: 75, max: 90 },
  { label: "90–100", min: 90, max: 101 },
];

function timestamp(value?: string | null) {
  if (!value) return NaN;
  return Date.parse(/T/.test(value) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value + "Z" : value);
}

function Panel({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 className="font-heading text-lg font-bold tracking-tight text-slate-950">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ChartEmpty() {
  return <p className="rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">No data in this view.</p>;
}

function Columns({ values, label, tone }: { values: { label: string; count: number }[]; label: string; tone: string }) {
  const peak = Math.max(1, ...values.map((item) => item.count));
  if (!values.some((item) => item.count)) return <ChartEmpty />;
  return (
    <div role="group" aria-label={label} className="grid grid-flow-col auto-cols-fr gap-1 sm:gap-3">
      {values.map((item) => (
        <div key={item.label} className="min-w-0 text-center">
          <div className="relative flex h-32 items-end justify-center border-b border-slate-200 bg-[linear-gradient(to_bottom,#e2e8f0_1px,transparent_1px)] bg-[length:100%_25%]">
            <div className="flex h-full w-full flex-col justify-end">
              <span className="mb-1 text-xs font-semibold tabular-nums text-slate-600">{item.count}</span>
              <div aria-hidden="true" className={`mx-auto w-3/4 max-w-14 rounded-t ${tone}`} style={{ height: `${item.count / peak * 78}%` }} />
            </div>
          </div>
          <span className="mt-2 block text-[11px] font-medium leading-tight tabular-nums text-slate-600">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

function exportReports(rows: CandidateReportListItem[]) {
  const escape = (value: unknown) => {
    const raw = String(value ?? "");
    const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const content = [
    ["Candidate", "Posting", "Final score", "Recommendation", "Completed at"],
    ...rows.map((row) => [row.candidate_name, row.job_posting_title, row.final_score, row.recommendation, row.completed_at]),
  ].map((line) => line.map(escape).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "jobest-reports.csv";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ReportsPage() {
  const [data, setData] = useState<{ reports: CandidateReportListItem[]; candidates: CandidateListItem[]; jobs: JobPostingRecord[] }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [role, setRole] = useState("all");
  const [trendWindow, setTrendWindow] = useState(28);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let current = true;
    Promise.all([listReports(), listAllCandidates(), listJobPostings()])
      .then(([reports, candidates, jobs]) => {
        if (current) setData({ reports, candidates, jobs: jobs.postings });
      })
      .catch((cause: unknown) => {
        if (current) setError(cause instanceof Error ? cause.message : "Could not load reports.");
      });
    return () => { current = false; };
  }, [attempt]);

  const roles = new Map(data?.jobs.map((job) => [job.id, job.title]));
  for (const row of [...(data?.candidates ?? []), ...(data?.reports ?? [])]) roles.set(row.job_posting_id, row.job_posting_title);
  const inScope = (row: { job_posting_id: string }) => role === "all" || row.job_posting_id === role;
  const reports = (data?.reports ?? []).filter(inScope);
  const candidates = (data?.candidates ?? []).filter(inScope);
  const covered = new Set(reports.map((row) => row.candidate_id));
  const coveredCount = candidates.filter((row) => covered.has(row.id)).length;
  const coverage = candidates.length ? Math.round(coveredCount / candidates.length * 100) : null;
  const scores = reports.flatMap(({ final_score }) => typeof final_score === "number" && Number.isFinite(final_score) && final_score >= 0 && final_score <= 100 ? [final_score] : []);
  const average = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : null;
  const scoreData = scoreBands.map(({ label, min, max }) => ({ label, count: scores.filter((value) => value >= min && value < max).length }));
  const recommendationCounts = new Map<string, number>();
  for (const row of reports) {
    const key = row.recommendation?.trim().replace(/[_-]+/g, " ").toLowerCase() || "Not recorded";
    recommendationCounts.set(key, (recommendationCounts.get(key) ?? 0) + 1);
  }
  const recommendations = [...recommendationCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const byRole = [...roles].filter(([id]) => role === "all" || role === id).map(([id, name]) => {
    const pool = candidates.filter((row) => row.job_posting_id === id);
    return { id, name, total: pool.length, ready: pool.filter((row) => covered.has(row.id)).length };
  }).sort((a, b) => (b.total - b.ready) - (a.total - a.ready) || b.total - a.total || a.name.localeCompare(b.name));
  const withoutReport = candidates.length - coveredCount;
  const largestGap = byRole.find((posting) => posting.total > posting.ready);
  const inProgress = candidates.filter((row) => !covered.has(row.id) && ["queued", "processing"].includes(row.analysis_status)).length;
  const topReports = reports.filter((row) => typeof row.final_score === "number" && Number.isFinite(row.final_score))
    .sort((a, b) => (b.final_score ?? 0) - (a.final_score ?? 0)).slice(0, 5);
  const dated = reports.map((row) => timestamp(row.completed_at)).filter(Number.isFinite);
  const anchorDay = dated.length ? Math.floor(dated.reduce((latest, date) => Math.max(latest, date)) / dayMs) + 1 : 0;
  const bucketDays = trendWindow === 28 ? 7 : 14;
  const trend = Array.from({ length: trendWindow / bucketDays }, (_, index) => {
    const start = (anchorDay - trendWindow + index * bucketDays) * dayMs;
    const end = start + bucketDays * dayMs;
    return { label: dateFormat.format(start), count: dated.filter((date) => date >= start && date < end).length };
  });
  const search = query.trim().toLowerCase();
  const visible = reports.filter((row) => `${row.candidate_name} ${row.job_posting_title} ${row.recommendation ?? ""}`.toLowerCase().includes(search))
    .sort((a, b) => (timestamp(b.completed_at) || 0) - (timestamp(a.completed_at) || 0));

  return (
    <AppShell title="Hiring Report" subtitle="Review candidate evidence and analysis outcomes by posting." actions={
      <Link className={control} href="/reports">Back to reports</Link>
    }>
      {error ? (
        <div role="alert" className="rounded-xl border border-rose-200 bg-white p-6">
          <p className="text-sm text-rose-800">{error}</p>
          <button className={`${control} mt-4`} onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</button>
        </div>
      ) : !data ? (
        <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Loading report analytics…</p>
      ) : (
        <div className="space-y-4">
          <section aria-label="Report overview" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:px-5">
              <div>
                <h2 className="font-heading text-base font-bold text-slate-950">{role === "all" ? "Workspace overview" : roles.get(role)}</h2>
                <p className="mt-0.5 text-sm text-slate-600">{candidates.length ? `${coveredCount} of ${candidates.length} candidates have completed reports` : "No candidates in this view"}</p>
              </div>
              <label className="flex w-full flex-wrap items-center gap-2 text-xs font-semibold text-slate-700 sm:w-auto">
                Report scope
                <select className={`${control} w-full sm:max-w-72`} value={role} onChange={(event) => setRole(event.target.value)}>
                  <option value="all">All job postings</option>
                  {[...roles].map(([id, title]) => <option key={id} value={id}>{title}</option>)}
                </select>
              </label>
            </div>
            <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {[
                ["Candidates", candidates.length, "Applications in scope"],
                ["Reports ready", reports.length, "Completed candidate reports"],
                ["Report coverage", coverage === null ? "—" : `${coverage}%`, `${withoutReport} without a report`],
                ["Average final score", average === null ? "—" : `${average}/100`, `${scores.length} scored reports`],
              ].map(([label, value, detail], index) => {
                const Icon = metricIcons[index];
                return (
                <div key={label} className="rounded-xl border border-indigo-100 bg-gradient-to-br from-white to-indigo-50/60 p-3 sm:p-4">
                  <div className="flex items-start gap-3">
                    <span className="hidden rounded-lg bg-indigo-100 p-2 text-indigo-700 sm:block"><Icon size={17} aria-hidden="true" /></span>
                    <div className="min-w-0">
                  <dt className="text-xs font-semibold text-slate-600">{label}</dt>
                  <dd className="mt-1 font-heading text-2xl font-bold tabular-nums tracking-tight text-slate-950 sm:text-3xl">{value}</dd>
                  <dd className="mt-1 text-xs text-slate-600">{detail}</dd>
                    </div>
                  </div>
                </div>
              );})}
            </dl>
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <Panel title="Final score distribution" description="Completed reports by score band.">
              <Columns values={scoreData} label="Reports by final score band" tone="bg-indigo-600" />
            </Panel>
            <Panel title="Analysis progress" description="The current state of candidates in scope.">
              {candidates.length ? (
                <ul className="space-y-3">
                  {[
                    { label: "Report ready", count: coveredCount, tone: "bg-indigo-600" },
                    { label: "Queued or running", count: inProgress, tone: "bg-blue-500" },
                    { label: "No report or active run", count: withoutReport - inProgress, tone: "bg-slate-400" },
                  ].map(({ label, count, tone }) => (
                    <li key={label}>
                      <div className="mb-1 flex justify-between gap-2 text-xs font-medium text-slate-700"><span>{label}</span><span className="tabular-nums">{count}</span></div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true"><div className={`h-full ${tone}`} style={{ width: `${count / candidates.length * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              ) : <ChartEmpty />}
            </Panel>
            <Panel title="Top final scores" description="Highest-scoring reports in this view.">
              {topReports.length ? (
                <ol className="space-y-2.5">
                  {topReports.map((row) => (
                    <li key={row.analysis_run_id}>
                      <Link href={`/candidates/${row.candidate_id}/report`} className="group flex items-center gap-3 rounded-sm text-xs font-semibold text-slate-800 hover:text-indigo-700 focus-visible:outline focus-visible:outline-indigo-600">
                        <span className="min-w-0 flex-1 truncate group-hover:underline" title={row.candidate_name}>{row.candidate_name}</span>
                        <span className="h-1.5 w-12 overflow-hidden rounded-full bg-indigo-50 sm:w-16" aria-hidden="true"><span className="block h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, Math.max(0, row.final_score ?? 0))}%` }} /></span>
                        <span className="w-10 text-right tabular-nums">{row.final_score}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : <ChartEmpty />}
            </Panel>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-heading text-lg font-bold text-slate-950">Top candidate reports</h2><p className="text-sm text-slate-600">Ranked by recorded final score.</p></div>
              <a href="#candidate-reports" className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline">All reports <ArrowRight size={15} aria-hidden="true" /></a>
            </div>
            {topReports.length ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[34rem] text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600"><tr><th scope="col" className="px-3 py-2">Candidate</th><th scope="col" className="px-3 py-2">Posting</th><th scope="col" className="px-3 py-2">Final score</th><th scope="col" className="px-3 py-2">Recommendation</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{topReports.map((row) => (
                    <tr key={row.analysis_run_id}>
                      <td className="px-3 py-2.5 font-semibold"><Link className="text-indigo-700 hover:underline" href={`/candidates/${row.candidate_id}/report`}>{row.candidate_name}</Link></td>
                      <td className="px-3 py-2.5 text-slate-600">{row.job_posting_title}</td>
                      <td className="px-3 py-2.5 font-semibold tabular-nums text-slate-950">{row.final_score}/100</td>
                      <td className="px-3 py-2.5 capitalize text-slate-700">{row.recommendation || "Not recorded"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <div className="mt-3"><ChartEmpty /></div>}
          </section>

          <details className="rounded-xl border border-slate-200 bg-slate-50/70">
            <summary className="cursor-pointer px-5 py-4 text-sm font-semibold text-slate-900 focus-visible:outline focus-visible:outline-indigo-600">More analytics</summary>
            <div className="grid gap-4 px-4 pb-4 xl:grid-cols-3">
            <Panel title="Report completions" description="Activity in the period ending on the latest report date.">
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-semibold text-slate-600"><CalendarDays size={14} aria-hidden="true" /> {bucketDays}-day intervals · UTC</span>
                <select aria-label="Completion trend period" className={control} value={trendWindow} onChange={(event) => setTrendWindow(Number(event.target.value))}>
                  <option value={28}>28 days</option><option value={84}>84 days</option>
                </select>
              </div>
              <Columns values={trend} label="Reports completed per interval" tone="bg-blue-600" />
            </Panel>
            <div className="order-first">
            <Panel title="Coverage by posting" description={largestGap ? `${largestGap.name} has the most candidates without a report.` : "Completed reports by posting."}>
              {byRole.some((row) => row.total) ? (
                <ul className="space-y-4">
                  {byRole.map(({ id, name, total, ready }) => (
                    <li key={id}>
                      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                        <button className="text-left font-semibold text-slate-800 hover:text-blue-800 hover:underline" onClick={() => setRole(id)}>{name}</button>
                        <span className="shrink-0 text-xs tabular-nums text-slate-600">{ready} of {total} ready</span>
                      </div>
                      <div className="h-3 overflow-hidden rounded-sm bg-slate-200" aria-hidden="true">
                        <div className="h-full bg-blue-600" style={{ width: `${total ? ready / total * 100 : 0}%` }} />
                      </div>
                      <p className="mt-1 text-xs tabular-nums text-slate-500">{total - ready} without a report</p>
                    </li>
                  ))}
                </ul>
              ) : <ChartEmpty />}
            </Panel>
            </div>
            <Panel title="Recommendation breakdown" description="Recorded analysis recommendations across reports in scope.">
              {recommendations.length ? (
                <>
                  <div className="mb-5 flex h-3 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                    {recommendations.map(([name, count], index) => <span key={name} className={colors[index % colors.length]} style={{ width: `${count / reports.length * 100}%` }} />)}
                  </div>
                  <ul className="space-y-3">
                    {recommendations.map(([name, count], index) => (
                      <li key={name} className="flex items-center gap-2.5 text-sm">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${colors[index % colors.length]}`} aria-hidden="true" />
                        <span className="flex-1 capitalize text-slate-800">{name}</span>
                        <span className="tabular-nums text-slate-600">{count} · {Math.round(count / reports.length * 100)}%</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : <ChartEmpty />}
            </Panel>
            </div>
          </details>

          <section id="candidate-reports" className="scroll-mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
              <div>
                <h2 className="flex items-center gap-2 font-heading text-lg font-bold text-slate-950"><Layers size={17} aria-hidden="true" /> Candidate reports</h2>
                <p className="mt-1 text-sm text-slate-600">{visible.length} of {reports.length} reports</p>
              </div>
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <label className="relative min-w-0 flex-1">
                  <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-slate-500" />
                  <input aria-label="Search reports" className={`${control} w-full pl-9`} placeholder="Search reports" value={query} onChange={(event) => setQuery(event.target.value)} />
                </label>
                <button className={`${control} inline-flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50`} disabled={!visible.length} onClick={() => exportReports(visible)}>
                  <ArrowDownToLine size={15} aria-hidden="true" /> CSV
                </button>
              </div>
            </div>
            {visible.length ? (
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {visible.map((row) => (
                  <li key={row.analysis_run_id}>
                    <Link href={`/candidates/${row.candidate_id}/report`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-4 hover:bg-blue-50/50 focus-visible:bg-blue-50 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,0.5fr)_5rem_1rem] sm:px-6">
                      <div className="min-w-0"><p className="break-words text-sm font-bold text-slate-900">{row.candidate_name}</p><p className="mt-1 break-words text-xs text-slate-600">{row.job_posting_title}</p></div>
                      <div className="text-right text-xs text-slate-600 sm:text-left"><p className="capitalize">{row.recommendation || "Not recorded"}</p><p className="mt-1">{Number.isFinite(timestamp(row.completed_at)) ? dateFormat.format(timestamp(row.completed_at)) : "Date unavailable"}{row.final_score == null ? null : <span className="ml-2 font-semibold text-slate-900 sm:hidden">{row.final_score}/100</span>}</p></div>
                      <span className="hidden text-right text-sm font-semibold tabular-nums text-slate-900 sm:block">{row.final_score == null ? "—" : `${row.final_score}/100`}</span>
                      <ArrowRight size={15} aria-hidden="true" className="hidden text-blue-700 sm:block" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="border-t border-slate-100 px-6 py-8 text-sm text-slate-600">{search ? "No reports match your search." : "No completed reports for this view."}</p>}
          </section>
        </div>
      )}
    </AppShell>
  );
}
