'use client';
import React, { useEffect, useState } from 'react';
import { App } from '@modelcontextprotocol/ext-apps';
import { useWidgetSDK, WidgetLayout } from '@nitrostack/widgets';

type Args = Record<string, unknown>;
type Host = { output: unknown; input: Args; theme?: string; search: (args: Args) => Promise<unknown> };

function Content({ render }: { render: (host: Host) => React.ReactNode }) {
  const sdk = useWidgetSDK();
  const [app, setApp] = useState<App>();
  const [input, setInput] = useState<Args>({});
  const [output, setOutput] = useState<unknown>();
  const [theme, setTheme] = useState<string>();
  useEffect(() => {
    if (sdk.isReady || window.parent === window) return;
    const bridge = new App({name:'FieldOps records',version:'1.0.0'}, {});
    bridge.ontoolinput = data => setInput(data.arguments ?? {});
    bridge.ontoolresult = data => setOutput(data.structuredContent);
    bridge.onhostcontextchanged = data => setTheme(data.theme);
    let active = true;
    void bridge.connect().then(() => {
      if (active) { setApp(bridge); setTheme(bridge.getHostContext()?.theme); }
    }).catch(() => {});
    return () => { active = false; void bridge.close(); };
  }, [sdk.isReady]);

  const host: Host = sdk.isReady ? {
    input: sdk.getToolInput<Args>() ?? {}, output: sdk.getToolOutput(), theme:sdk.theme ?? undefined,
    search: async args => {
      const result = await sdk.callTool('search_records', args);
      if (result.isError) throw new Error('Search failed');
      return result.structuredContent ?? JSON.parse(result.result);
    },
  } : { input, output, theme, search: async args => {
    if (!app) throw new Error('Host unavailable');
    const result = await app.callServerTool({name:'search_records',arguments:args});
    if (result.isError) throw new Error('Search failed');
    return result.structuredContent;
  } };
  return <main data-theme={host.theme}>{host.output ? render(host) : <p role="status">Waiting for tool results…</p>}</main>;
}
export function WidgetHost({ render }: { render: (host: Host) => React.ReactNode }) {
  return <WidgetLayout><Content render={render}/></WidgetLayout>;
}
