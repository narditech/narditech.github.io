"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

export interface SeriesIndexPart {
  slug: string;
  href: string;
  title: string;
  summary: string;
  dateLabel: string;
  part: number;
  readingMinutes: number;
  scheduled?: boolean;
}

export interface SeriesIndexGroup {
  id: string;
  title: string;
  summary: string;
  tags?: string[];
  mostRead?: boolean;
  repo?: string;
  dateRange: string;
  parts: SeriesIndexPart[];
}

function hashId(): string {
  if (typeof window === "undefined") return "";
  try {
    return decodeURIComponent(window.location.hash.replace(/^#/, ""));
  } catch {
    return window.location.hash.replace(/^#/, "");
  }
}

export function SeriesIndex({ series }: { series: SeriesIndexGroup[] }) {
  const ids = useMemo(() => series.map((s) => s.id), [series]);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const expandFromHash = useCallback(() => {
    const id = hashId();
    if (!id || !ids.includes(id)) return;
    setOpen((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    });
  }, [ids]);

  useEffect(() => {
    expandFromHash();
    window.addEventListener("hashchange", expandFromHash);
    return () => window.removeEventListener("hashchange", expandFromHash);
  }, [expandFromHash]);

  const allOpen = ids.length > 0 && ids.every((id) => open[id]);

  const toggleAll = () => {
    const next = !allOpen;
    setOpen(Object.fromEntries(ids.map((id) => [id, next])));
  };

  const toggle = (id: string) => {
    setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="series-index">
      <div className="series-toolbar">
        <button type="button" className="series-toggle-all" onClick={toggleAll} aria-pressed={allOpen}>
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>
      {series.map((s) => {
        const expanded = Boolean(open[s.id]);
        const panelId = `${s.id}-parts`;
        const partCount = s.parts.length === 1 ? "1 part" : `${s.parts.length} parts`;
        const start = s.parts[0];
        return (
          <article key={s.id} id={s.id} className={`series-card${expanded ? " is-open" : ""}`}>
            <div
              className="series-card-head"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("a,button")) return;
                toggle(s.id);
              }}
            >
              <div className="series-card-toggle-row">
                <div className="series-card-copy">
                  <div className="series-card-title-row">
                    <h2 className="series-card-heading" id={`${s.id}-title`}>{s.title}</h2>
                    {s.mostRead && <span className="most-read">Most read</span>}
                  </div>
                  {s.summary && <p className="series-card-summary" id={`${s.id}-summary`}>{s.summary}</p>}
                  <div className="series-card-meta">
                    <span className="count">{partCount}</span>
                    {s.dateRange && <span className="count">{s.dateRange}</span>}
                    {s.tags && s.tags.length > 0 && (
                      <span className="series-tags">
                        {s.tags.map((tag) => (
                          <span key={tag} className="series-tag">{tag}</span>
                        ))}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="series-card-toggle"
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  aria-labelledby={`${s.id}-title`}
                  aria-describedby={s.summary ? `${s.id}-summary` : undefined}
                  onClick={() => toggle(s.id)}
                >
                  <span className="series-chevron" aria-hidden="true" />
                </button>
              </div>
              <div className="series-card-links">
                {start && (
                  <Link className="series-start" href={start.href}>
                    Start at part 1
                  </Link>
                )}
                {s.repo && (
                  <a className="back-link" href={s.repo} target="_blank" rel="noopener noreferrer">
                    {s.repo.replace("https://", "")} ↗
                  </a>
                )}
              </div>
            </div>
            <div id={panelId} className="series-card-panel" hidden={!expanded}>
              <div className="index">
                {s.parts.map((a) => (
                  <Link key={a.slug} href={a.href} className="index-row">
                    <span className="num">{String(a.part).padStart(2, "0")}</span>
                    <span>
                      <span className="meta-line" style={{ display: "block" }}>
                        Part {a.part} · {a.dateLabel} · {a.readingMinutes} min read{a.scheduled && <span className="sched-tag">Scheduled</span>}
                      </span>
                      <h3>{a.title}</h3>
                      <p>{a.summary}</p>
                    </span>
                    <span className="side"><span className="go">Read →</span></span>
                  </Link>
                ))}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
