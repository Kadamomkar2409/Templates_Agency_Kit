import React, { useState } from 'react';
import { columnsOf, Frame, numeric, Value, type Row, type Column, type TableResult } from './common.js';

type Sort = {field:string;direction:'asc'|'desc'};
export function Rows({columns, rows, sort, onSort, sortable = [], label}: {columns:Column[];rows:Row[];sort?:Sort;
  onSort?:(field:string)=>void;sortable?:string[];label:string}) {
  if (!rows.length) return <p>No rows returned.</p>;
  return <div className="scroll" tabIndex={0} role="region" aria-label={label}><table aria-label={label}><thead><tr>
    {columns.map(c => <th key={c.name} scope="col" className={numeric(c)?'num':''}
      aria-sort={sort?.field === c.name ? sort.direction === 'asc' ? 'ascending':'descending':undefined}>
      {onSort && sortable.includes(c.name) ? <button onClick={() => onSort(c.name)} aria-label={'Sort by '+c.name}>{c.name}
        {sort?.field === c.name ? sort.direction === 'asc' ? ' ↑':' ↓':''}</button> : c.name}</th>)}
  </tr></thead><tbody>{rows.map((r,i) => <tr key={i}>{columns.map(c =>
    <td key={c.name} className={numeric(c)?'num':''}><Value column={c} value={r[c.name]}/></td>)}</tr>)}</tbody></table></div>;
}

export function ResultTable({initial,input,search}: {initial:TableResult;input:Row;search:(args:Row)=>Promise<unknown>}) {
  const remote = 'next_cursor' in initial;
  const [pages,setPages] = useState([initial]);
  const [index,setIndex] = useState(0);
  const [sort,setSort] = useState<Sort|undefined>(Array.isArray(input.sort) ? input.sort[0] : undefined);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const page = remote ? pages[index] : initial;
  const columns = columnsOf(page);
  const count = remote ? pages.length : Math.max(1,Math.ceil(initial.rows.length/10));
  const sortable = remote ? page.sortable_fields ?? [] : columns.map(c => c.name);
  const ordered = [...page.rows];
  if (!remote && sort) {
    const col = columns.find(c => c.name === sort.field)!;
    ordered.sort((a,b) => {
      const x = a[col.name], y = b[col.name];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      const diff = numeric(col) ? Number(x)-Number(y) : String(x).localeCompare(String(y));
      return sort.direction === 'asc' ? diff : -diff;
    });
  }
  async function load(next?: Sort) {
    setBusy(true); setError('');
    try {
      const args: Row = {...input, cursor:next ? null : page.next_cursor};
      if (next) args.sort = [next];
      else if (sort && pages[0] !== initial) args.sort = [sort];
      const result = await search(args) as TableResult;
      if (!Array.isArray(result?.rows) || !Array.isArray(result.columns)) throw new Error();
      if (next) { setPages([result]); setSort(next); setIndex(0); }
      else { setPages([...pages,result]); setIndex(index+1); }
    } catch { setError('The search could not be completed. Try again.'); }
    finally { setBusy(false); }
  }
  function changeSort(field:string) {
    const next:Sort = {field,direction:sort?.field === field && sort.direction === 'asc' ? 'desc':'asc'};
    if (remote) void load(next);
    else { setSort(next); setIndex(0); }
  }
  return <Frame title={remote ? 'Search results':'Report results'}>
    {page.truncated && <p className="notice" role="status">{remote ? 'Results truncated. More rows are available.':'Report truncated at the configured row limit.'}</p>}
    <fieldset style={{border:0,padding:0,margin:0,minWidth:0}} disabled={busy} aria-label="Results">
      <Rows label="Result rows" rows={remote ? ordered : ordered.slice(index*10,(index+1)*10)} columns={columns} sortable={sortable} sort={sort} onSort={changeSort}/>
      <nav aria-label="Result pages"><button disabled={!index} onClick={() => setIndex(index-1)}>Previous</button>
        <span aria-live="polite">Page {index+1}</span>
        <button disabled={index+1 >= count && !(remote && page.next_cursor)}
          onClick={() => index+1 < count ? setIndex(index+1) : void load()}>Next</button></nav>
    </fieldset>{error && <p role="alert">{error}</p>}
  </Frame>;
}
