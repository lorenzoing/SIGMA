// This release intentionally permits only the demonstration code.
export function identify(code){return String(code).trim().toUpperCase()==='DEMO-01'?{code:'DEMO-01',mode:'demo'}:null;}
