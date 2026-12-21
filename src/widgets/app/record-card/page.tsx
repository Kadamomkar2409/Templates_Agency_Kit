'use client';
import React from 'react';
import { WidgetHost } from '../../host.js';
import { RecordCard, type CardResult } from '../../views/card.js';
export default function Page() {
  return <WidgetHost render={({output}) => <RecordCard data={output as CardResult}/>}/>;
}
