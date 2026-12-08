// Offline contract tests execute the checked-in action graph with fake connectors.
// Only Workflow Definition Language functions used by these scenarios are modelled.
import { existsSync, readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { DateTime } from "luxon";

// Some deployments use only the Google delivery target. Retain these contracts
// for checkouts that also include the optional Outlook template.
const template = new URL("../deploy/outlook.json", import.meta.url);
const hasOutlookTemplate = existsSync(template);
const outlookTest = it.skipIf(!hasOutlookTemplate);
const resource = hasOutlookTemplate ? JSON.parse(readFileSync(template, "utf8")).resources[0] : undefined;
type Status = "Succeeded" | "Failed" | "Skipped";
type Result = {status: Status; outputs?: unknown};
type Action = {type:string; inputs:any; runAfter?:Record<string,Status[]>; actions?:Record<string,Action>; else?:{actions:Record<string,Action>}; expression?:string};

function scheduledRun(instant:string, claims:Set<string>, send:(mail:unknown)=>void, endpoint:()=>unknown) {
  const results: Record<string,Result> = {};
  const local = DateTime.fromISO(instant,{setZone:true}).setZone("Australia/Melbourne");
  const operations = {
    utcNow: () => instant,
    convertTimeZone: () => local.toISO(),
    dayOfWeek: () => local.weekday % 7,
    formatDateTime: (value:string, fmt:string) => DateTime.fromISO(value,{setZone:true}).toFormat(fmt),
    int:Number, sub:(a:number,b:number)=>a-b, if:(test:boolean,a:unknown,b:unknown)=>test?a:b,
    equals:(a:unknown,b:unknown)=>a===b, or:(...xs:boolean[])=>xs.some(Boolean),
    and:(...xs:boolean[])=>xs.every(Boolean), less:(a:number,b:number)=>a<b,
    outputs:(name:string)=>results[name]?.outputs, actions:(name:string)=>results[name],
    body:(name:string)=>results[name]?.outputs, json:JSON.parse,
    parameters:(name:string)=>name==="recipient"?"test@example.org":"https://example.org/container",
    concat:(...values:string[])=>values.join(""), replace:(s:string,a:string,b:string)=>s.replaceAll(a,b),
    decodeUriComponent:decodeURIComponent, contains:(s:string,a:string)=>s.includes(a), string: JSON.stringify,
  };
  function evaluate(value:string) {
    if (!value.startsWith("@")) return value;
    const expr = value.slice(1).replaceAll("?[","?.[").replace(/\bif\(/g,"choose(");
    const names = Object.keys(operations).map(name=>name==="if"?"choose":name);
    return Function(...names, "return "+expr)(...Object.values(operations));
  }
  function execute(graph:Record<string,Action>) {
    for (const [name,action] of Object.entries(graph)) {
      if (!Object.entries(action.runAfter ?? {}).every(([dep,allowed])=>allowed.includes(results[dep]!.status))) {
        results[name]={status:"Skipped"};
        continue;
      }
      try {
        let out;
        switch(action.type) {
          case "Compose": out=evaluate(action.inputs); break;
          case "If": execute((evaluate(action.expression!)?action.actions:action.else?.actions) ?? {}); break;
          case "ParseJson": out=evaluate(action.inputs.content); if (!out?.subject || !out?.body) throw Error(); break;
          case "Http":
            if (action.inputs.method==="GET") out=endpoint();
            else {
              const key=evaluate(action.inputs.uri);
              expect(action.inputs.headers["If-None-Match"]).toBe("*");
              if (claims.has(key)) { results[name]={status:"Failed",outputs:{statusCode:412}}; continue; }
              claims.add(key);
            }
            break;
          case "ApiConnection":
            expect(action.inputs.retryPolicy.type).toBe("none");
            send(Object.fromEntries(Object.entries(action.inputs.body).map(([key,value])=>[key,evaluate(String(value))])));
            break;
          default: throw Error(action.type);
        }
        results[name]={status:"Succeeded",outputs:out};
      } catch { results[name]={status:"Failed"}; }
    }
  }
  execute(resource.properties.definition.actions);
  return results;
}

const normal=()=>({subject:"Fridge-room AC tonight — leave ON",body:"Leave on.\nOutdoor forecast reaches 31°C."});
outlookTest("sends one message and suppresses replays through the workflow",()=>{
  const send=vi.fn(), claims=new Set<string>();
  for(let i=0;i<2;i++) scheduledRun("2026-12-08T06:07Z",claims,send,normal);
  expect(send).toHaveBeenCalledExactlyOnceWith({To:"test@example.org",Subject:normal().subject,Body:normal().body.replace("\n","<br>")});
});
outlookTest("uses fallback if the endpoint fails and exposes Outlook failures",()=>{
  const send=vi.fn(()=>{throw Error("timeout");});
  const result=scheduledRun("2026-12-12T04:07Z",new Set(),send,()=>{throw Error("offline");});
  expect(send).toHaveBeenCalledWith(expect.objectContaining({Subject:expect.stringContaining("manual check")}));
  expect(result.Send_Outlook?.status).toBe("Failed");
});
outlookTest.each(["2026-12-12T06:07Z","2026-12-08T06:56Z"])("skips wrong or late slot %s",time=>{
  const send=vi.fn(); scheduledRun(time,new Set(),send,normal);expect(send).not.toHaveBeenCalled();
});
