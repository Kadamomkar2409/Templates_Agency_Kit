import React from 'react';
import { Frame, Value, type Row, type Column } from './common.js';
import { Rows } from './table.js';

export type CardResult = {record:Row;columns:Column[];related:Record<string,{rows:Row[];truncated:boolean}>;related_columns:Record<string,Column[]>};
export function RecordCard({data}:{data:CardResult}) {
  return <Frame title="Record details"><dl>{data.columns.map(c => <React.Fragment key={c.name}><dt>{c.name}</dt>
    <dd><Value column={c} value={data.record[c.name]}/></dd></React.Fragment>)}</dl>
    {Object.entries(data.related).map(([name,list]) => <section key={name}><h2>{name}</h2>
      {list.truncated && <p className="notice">Related list truncated.</p>}
      <Rows label={name} columns={data.related_columns[name]} rows={list.rows}/></section>)}
  </Frame>;
}
