'use client';
import React from 'react';
import { WidgetHost } from '../../host.js';
import { ResultTable } from '../../views/table.js';
import type { TableResult } from '../../views/common.js';
export default function Page() {
  return <WidgetHost render={({input,output,search}) => <ResultTable key={JSON.stringify([input,output])}
    initial={output as TableResult} input={input} search={search}/>}/>;
}
