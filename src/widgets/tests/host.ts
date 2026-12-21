import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
declare global {
  interface Window {
    invoke(name:string,args:Record<string,unknown>):Promise<CallToolResult>;
    openWidget(html:string,input:Record<string,unknown>,result:CallToolResult):Promise<void>;
  }
}
window.openWidget = async (html,input,result) => {
  const frame = document.createElement('iframe');
  frame.title = 'Tool result';
  document.body.replaceChildren(frame);
  const bridge = new AppBridge(null,{name:'local-test-host',version:'1'},{serverTools:{}});
  bridge.oncalltool = ({name,arguments:args}) => window.invoke(name,args ?? {});
  bridge.oninitialized = async () => { await bridge.sendToolInput({arguments:input}); await bridge.sendToolResult(result); };
  await bridge.connect(new PostMessageTransport(frame.contentWindow!,frame.contentWindow!));
  frame.srcdoc = html;
};
