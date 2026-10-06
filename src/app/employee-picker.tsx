"use client";
import { useState, useRef, useEffect } from "react";
import { Search, Users } from "lucide-react";

export default function EmployeePicker({
  employees,
}: {
  employees: { id: string; name: string; role: string }[];
}) {
  const fieldset = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    const form = fieldset.current?.closest("form");
    const reset = () => {
      select([]);
      setSearch("");
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, []);
  const [search, setSearch] = useState("");
  const [selected, select] = useState<string[]>([]);
  const needle = search.trim().toLowerCase();
  const matches = employees.filter((e) =>
    `${e.name} ${e.role}`.toLowerCase().includes(needle),
  );
  return (
    <fieldset className="employee-picker" ref={fieldset}>
      <legend>Assign employees</legend>
      <div className="employee-picker-heading">
        <div className="history-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            aria-label="Search employees to assign"
            placeholder="Find an employee…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <span role="status">
          <Users size={14} /> {selected.length} selected
        </span>
      </div>
      <div className="employee-picker-options">
        {employees.map((e) => (
          <label key={e.id} hidden={!matches.includes(e)}>
            <input
              type="checkbox"
              name="employees"
              value={e.id}
              checked={selected.includes(e.id)}
              onChange={(event) =>
                select(
                  event.target.checked
                    ? [...selected, e.id]
                    : selected.filter((id) => id !== e.id),
                )
              }
            />
            <span>
              {e.name}
              <small>{e.role}</small>
            </span>
          </label>
        ))}
      </div>
      {!matches.length && (
        <p className="muted">No employees match. Try a different name.</p>
      )}
      <small className="muted">
        Select the employees working this shift. You can select more than one.
      </small>
    </fieldset>
  );
}
