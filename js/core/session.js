// Normalize the only identifier enabled for this release. Authentication happens in auth.js.
export function identify(code){return String(code).trim().toUpperCase()==='DEMO-01'?{code:'DEMO-01',mode:'demo'}:null;}
