"use client";

import { useMemo, useState } from "react";
import RecordPreview from "../record-preview";
import { Search, SlidersHorizontal } from "lucide-react";
import { dateTime, quantity, rupees, type StationReading } from "@/lib/domain";
import { validBusinessDate } from "@/lib/reporting";

export type HistoryRow = Pick<
  StationReading,
  | "approval"
  | "id"
  | "businessDate"
  | "reference"
  | "at"
  | "nozzleName"
  | "productName"
  | "opening"
  | "closing"
  | "quantity"
  | "unit"
  | "sale"
  | "cash"
  | "digital"
  | "upi"
  | "card"
  | "credit"
> & { pump: string };
export default function ReadingHistory({ rows }: { rows: HistoryRow[] }) {
  const [query, setQuery] = useState("");
  const [nozzle, setNozzle] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [fuel, setFuel] = useState("");
  const [size, setSize] = useState(15);
  const invalidRange =
    (!!from && !validBusinessDate(from)) ||
    (!!to && !validBusinessDate(to)) ||
    (!!from && !!to && from > to);
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      rows
        .filter(
          (row) =>
            !invalidRange &&
            (!from || row.businessDate >= from) &&
            (!to || row.businessDate <= to) &&
            (!fuel || `${row.productName}:${row.unit}` === fuel) &&
            (!nozzle || row.nozzleName === nozzle) &&
            (!needle ||
              [
                row.reference,
                row.nozzleName,
                row.productName,
                row.pump,
                row.businessDate,
                dateTime(row.at),
              ]
                .join(" ")
                .toLowerCase()
                .includes(needle)),
        )
        .sort((a, b) =>
          sort === "sales"
            ? b.sale - a.sale
            : sort === "oldest"
              ? Date.parse(a.at) - Date.parse(b.at)
              : Date.parse(b.at) - Date.parse(a.at),
        ),
    [rows, needle, nozzle, sort, from, to, fuel, invalidRange],
  );
  const pages = Math.max(1, Math.ceil(visible.length / size));
  const selectedPage = Math.min(page, pages);
  const pageRows = visible.slice(
    (selectedPage - 1) * size,
    selectedPage * size,
  );
  const reset = () => {
    setQuery("");
    setNozzle("");
    setSort("newest");
    setPage(1);
    setFrom("");
    setTo("");
    setFuel("");
  };
  const exportParams = new URLSearchParams({ format: "reading-sales" });
  if (from) exportParams.set("from", from);
  if (to) exportParams.set("to", to);
  if (nozzle) exportParams.set("nozzleName", nozzle);
  if (needle) exportParams.set("q", query.trim());
  if (fuel) {
    const row = rows.find((r) => `${r.productName}:${r.unit}` === fuel);
    if (row) {
      exportParams.set("fuel", row.productName);
      exportParams.set("unit", row.unit);
    }
  }
  return (
    <div className="reading-history" data-testid="reading-history">
      <div className="history-toolbar simple-toolbar">
        <div className="history-search">
          <Search size={17} aria-hidden="true" />
          <input
            aria-label="Search reading history"
            type="search"
            placeholder="Search reference, fuel or pump…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <details className="filter-drawer">
          <summary>
            <SlidersHorizontal size={16} /> Filters & sort
            {[nozzle, fuel, from, to, sort !== "newest" ? sort : ""].filter(
              Boolean,
            ).length > 0 && (
              <span className="filter-count">
                {
                  [
                    nozzle,
                    fuel,
                    from,
                    to,
                    sort !== "newest" ? sort : "",
                  ].filter(Boolean).length
                }
              </span>
            )}
          </summary>
          <div className="filter-fields">
            <label>
              <span>
                <SlidersHorizontal size={13} aria-hidden="true" /> Nozzle
              </span>
              <select
                aria-label="Filter history by nozzle"
                value={nozzle}
                onChange={(e) => {
                  setNozzle(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All nozzles</option>
                {[...new Set(rows.map((row) => row.nozzleName))].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              Fuel
              <select
                aria-label="Filter history by fuel"
                value={fuel}
                onChange={(e) => {
                  setFuel(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All fuels</option>
                {[
                  ...new Map(
                    rows.map((row) => [`${row.productName}:${row.unit}`, row]),
                  ).values(),
                ].map((row) => (
                  <option
                    key={`${row.productName}:${row.unit}`}
                    value={`${row.productName}:${row.unit}`}
                  >
                    {row.productName} ({row.unit})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sort by
              <select
                aria-label="Sort reading history"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="sales">Highest sale</option>
              </select>
            </label>

            <label>
              From business date
              <input
                aria-label="Reading history from date"
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              To business date
              <input
                aria-label="Reading history to date"
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(1);
                }}
              />
            </label>
            <label>
              Rows per page
              <select
                aria-label="Reading history rows per page"
                value={size}
                onChange={(e) => {
                  setSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                {[15, 30, 50].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
        </details>
        {(query || nozzle || fuel || from || to || sort !== "newest") && (
          <button type="button" className="text-link" onClick={reset}>
            Clear filters
          </button>
        )}
        {!invalidRange && (
          <a className="text-link" href={`/api/export?${exportParams}`}>
            Export matching readings →
          </a>
        )}
      </div>
      {invalidRange && (
        <p className="notice error" role="alert">
          Choose a valid date range. From date must precede To date.
        </p>
      )}
      {(nozzle || fuel || from || to) && (
        <div
          className="active-filter-chips"
          aria-label="Active reading filters"
        >
          {nozzle && (
            <button
              type="button"
              onClick={() => {
                setNozzle("");
                setPage(1);
              }}
            >
              Nozzle: {nozzle} ×
            </button>
          )}
          {fuel && (
            <button
              type="button"
              onClick={() => {
                setFuel("");
                setPage(1);
              }}
            >
              Fuel: {fuel.split(":")[0]} ×
            </button>
          )}
          {(from || to) && (
            <button
              type="button"
              onClick={() => {
                setFrom("");
                setTo("");
                setPage(1);
              }}
            >
              {from || "Any date"} → {to || "Now"} ×
            </button>
          )}
        </div>
      )}
      <p className="history-result-count" role="status">
        {visible.length} of {rows.length} readings ·{" "}
        {rupees(visible.reduce((sum, row) => sum + row.sale, 0))} in matching
        sales
      </p>
      <div className="activity-list" aria-label="Station reading history">
        {pageRows.map((row, index) => (
          <div key={row.id}>
            {(index === 0 ||
              pageRows[index - 1].businessDate !== row.businessDate) && (
              <h3 className="activity-day">
                {new Date(
                  row.businessDate + "T12:00:00+05:30",
                ).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  timeZone: "Asia/Kolkata",
                })}
              </h3>
            )}
            <RecordPreview row={row} />
          </div>
        ))}
      </div>
      {pages > 1 && (
        <nav
          className="actions-row history-pagination"
          aria-label="Reading history pages"
        >
          <button
            type="button"
            className="secondary"
            disabled={selectedPage === 1}
            onClick={() => setPage(selectedPage - 1)}
          >
            Previous
          </button>
          <span role="status">
            Page {selectedPage} of {pages} · {(selectedPage - 1) * size + 1}–
            {Math.min(selectedPage * size, visible.length)} shown
          </span>
          <button
            type="button"
            className="secondary"
            disabled={selectedPage === pages}
            onClick={() => setPage(selectedPage + 1)}
          >
            Next
          </button>
          <label>
            Page{" "}
            <input
              aria-label="Reading history page number"
              type="number"
              min={1}
              max={pages}
              value={selectedPage}
              onChange={(e) => {
                const value = Number(e.target.value);
                if (Number.isInteger(value) && value >= 1 && value <= pages)
                  setPage(value);
              }}
              style={{ width: "5rem" }}
            />
          </label>
        </nav>
      )}
      {!visible.length && (
        <div className="history-empty">
          <Search size={24} aria-hidden="true" />
          <h3>
            {rows.length
              ? "No readings match your filters."
              : "Your first reading starts the record."}
          </h3>
          <p>
            {rows.length
              ? "Try another reference or show all nozzles."
              : "Post a meter reading and its payments to see the sale, stock movement and accounting here."}
          </p>
          {rows.length > 0 && (
            <button type="button" className="secondary" onClick={reset}>
              Show all readings
            </button>
          )}
        </div>
      )}
    </div>
  );
}
