import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ResultTable} from '../views/table.js';
import {RecordCard, type CardResult} from '../views/card.js';
import type {TableResult} from '../views/common.js';

export function renderResult(route:string, output:unknown) {
  if (route === 'record-card') return renderToStaticMarkup(<RecordCard data={output as CardResult}/>);
  return renderToStaticMarkup(<ResultTable initial={output as TableResult} input={{}} search={async () => {
    throw new Error('Rendering requested a tool call');
  }}/>);
}
