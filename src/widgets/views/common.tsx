import React from 'react';

export type Row = Record<string, unknown>;
export type Column = {name:string; type?:string; masked?:boolean};
export type TableResult = {columns:(Column|string)[]; rows:Row[]; truncated:boolean; next_cursor?:string|null;
  column_types?:Record<string,string>; sortable_fields?:string[]};

export function columnsOf(result: TableResult): Column[] {
  return result.columns.map(c => typeof c === 'string' ? {name:c,type:result.column_types?.[c]} : c);
}
export const numeric = (c: Column) => c.type === 'integer' || c.type === 'decimal';
export function Value({ value, column }: { value:unknown; column:Column }) {
  let text = String(value ?? '—');
  if (value != null && (column.type === 'date' || column.type === 'timestamp')) {
    const d = new Date(typeof value === 'string' && value.length === 10 ? value + 'T00:00:00' : String(value));
    if (Number.isFinite(d.valueOf())) text = new Intl.DateTimeFormat(undefined,
      column.type === 'date' ? {dateStyle:'medium'} : {dateStyle:'medium',timeStyle:'short'}).format(d);
  }
  return <>{text}{column.masked && <small className="mask">Masked</small>}</>;
}

export function Frame({ title, children }: {title:string;children:React.ReactNode}) {
  return <section className="panel"><style>{css}</style><h1>{title}</h1>{children}</section>;
}
const css = `
.panel {color-scheme:light dark;--bg:#fff;--fg:#172526;--muted:#445956;--line:#bdcac7;--tint:#edf5f2;--accent:#12644d}
@media(prefers-color-scheme:dark){.panel{--bg:#182321;--fg:#ebf3ef;--muted:#b8cbc4;--line:#52665e;--tint:#263931;--accent:#8ee1b7}}
[data-theme=dark] .panel{color-scheme:dark;--bg:#182321;--fg:#ebf3ef;--muted:#b8cbc4;--line:#52665e;--tint:#263931;--accent:#8ee1b7}
[data-theme=light] .panel{color-scheme:light;--bg:#fff;--fg:#172526;--muted:#445956;--line:#bdcac7;--tint:#edf5f2;--accent:#12644d}
.panel{background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,sans-serif;padding:clamp(12px,3vw,24px);overflow-wrap:anywhere}
.panel h1{font-size:1.35rem;margin:0 0 1rem}.panel h2{font-size:1.05rem;margin:1.4rem 0 .4rem}
.scroll{max-width:100%;overflow:auto}.panel table{border-collapse:collapse;width:100%}.panel th,.panel td{text-align:left;padding:.55rem .65rem;border-bottom:1px solid var(--line);vertical-align:top}
.panel th,.notice{background:var(--tint)}.panel .num{text-align:right;font-variant-numeric:tabular-nums}.panel button{font:inherit;color:var(--accent);background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:.35rem .65rem;cursor:pointer}
.panel th button{background:transparent;border:0;padding:.15rem;color:inherit;font-weight:650;text-decoration:underline;text-underline-offset:.22em}
.panel button:disabled{opacity:.55;cursor:default}.panel :focus-visible{outline:3px solid var(--accent);outline-offset:-2px}
.notice{padding:.55rem .8rem;border-inline-start:3px solid var(--accent)}.mask{color:var(--muted);margin-left:.45rem}
.panel nav{margin-top:.75rem;display:flex;align-items:center;gap:.7rem;flex-wrap:wrap}
.panel dl{display:grid;grid-template-columns:minmax(6rem,1fr) 2fr;margin:0}.panel dt,.panel dd{margin:0;padding:.45rem;border-bottom:1px solid var(--line)}.panel dt{font-weight:600}
`;
