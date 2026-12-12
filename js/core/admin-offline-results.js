// Importa únicamente archivos CSV elegidos por el investigador. No consulta,
// modifica ni transmite resultados. No conserva la respuesta o el enunciado.
import { competencies } from './engine.js';
export const MAX_RESULT_FILE_BYTES=2*1024*1024;
function parseCSV(text){
    const rows=[]; let row=[], cell='', state='start';
    const pushCell=()=>{row.push(cell);cell='';state='start';};
    const pushRow=()=>{pushCell();rows.push(row);row=[];};
    for(let i=0;i<text.length;i++){
        const ch=text[i];
        if(state==='quoted'){
            if(ch==='"'){
                if(text[i+1]==='"'){cell+='"';i++;}
                else state='closed';
            } else cell+=ch;
            continue;
        }
        if(ch===','){pushCell();continue;}
        if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;pushRow();continue;}
        if(state==='closed')throw new Error('CSV mal formado después de comillas.');
        if(ch==='"'){if(state!=='start')throw new Error('CSV mal formado.');state='quoted';}
        else {cell+=ch;state='plain';}
    }
    if(state==='quoted')throw new Error('CSV con comillas sin cerrar.');
    if(state!=='start'||row.length)pushRow();
    return rows;
}
export function parseResultCSV(text){
    const rows=parseCSV(text.replace(/^\uFEFF/,''));
    const header=rows.shift()??[];
    const required=['mode','student_code','attempt_id','module_id','challenge_id','challenge_version','question_id','competency','correct'];
    if(new Set(header).size!==header.length||!required.every(key=>header.includes(key)))throw new Error('El archivo no es un CSV de intentos SIGMA.');
    return rows.filter(row=>row.some(Boolean)).map(row=>{
        if(row.length!==header.length)throw new Error('Número de columnas inválido.');
        const get=key=>row[header.indexOf(key)]??'';
        const [mode,student,attempt,module,challenge,version,question,competency,correct]=required.map(get);
        if(!['demo','pilot'].includes(mode)||!student||!attempt||!module||!challenge||
            !/^\d+$/.test(version)||!question||!Object.hasOwn(competencies,competency)||!['0','1'].includes(correct))
            throw new Error('Registro de intento inválido.');
        return {mode,student,attempt,module,challenge,version,question,competency,correct:Number(correct),
            attemptKind:get('attempt_kind')};
    });
}
export function mergeResultRows(existing,incoming){
    const map=new Map();
    const attemptMetadata=new Map();
    for(const row of [...existing,...incoming]){
        const ownerKey=JSON.stringify([row.mode,row.attempt]);
        const metadata=JSON.stringify([row.student,row.module,row.challenge,row.version,row.attemptKind]);
        if(attemptMetadata.has(ownerKey)&&attemptMetadata.get(ownerKey)!==metadata)
            throw new Error('Un intento contiene datos de identidad o versión diferentes.');
        attemptMetadata.set(ownerKey,metadata);
        const key=JSON.stringify([row.mode,row.attempt,row.question]);
        if(map.has(key)&&JSON.stringify(map.get(key))!==JSON.stringify(row))
            throw new Error('Existen registros contradictorios para un mismo intento y pregunta.');
        map.set(key,row);
    }
    return [...map.values()];
}
export function summarizeImportedRows(rows,{mode,student='',module=''}){
    if(!['demo','pilot'].includes(mode))throw new Error('Selecciona un modo de datos.');
    const scoped=rows.filter(row=>row.mode===mode&&(!student||row.student===student)&&(!module||row.module===module));
    const correct=scoped.reduce((sum,row)=>sum+row.correct,0);
    const participants=new Set(scoped.map(row=>row.student)).size;
    const attempts=new Set(scoped.map(row=>row.attempt)).size;
    const byCompetency=Object.keys(competencies).map(id=>{
        const group=scoped.filter(row=>row.competency===id);
        return {id,total:group.length,correct:group.reduce((sum,row)=>sum+row.correct,0)};
    });
    return {participants,attempts,total:scoped.length,correct,byCompetency};
}
