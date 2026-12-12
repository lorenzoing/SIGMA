export const competencies = {interpretacion:'Interpretación y representación',formulacion:'Formulación y ejecución',argumentacion:'Argumentación'};
export function evaluate(question, raw) {
  if (question.type === 'choice') {
    if (!question.options.some(o => o.id === raw)) return {valid:false};
    return {valid:true,correct:raw===question.answer,value:raw};
  }
  if (question.type === 'numeric') {
    const text=String(raw??'').trim();
    if (!/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text)) return {valid:false};
    const value=Number(text.replace(',','.'));
    if (!Number.isFinite(value)) return {valid:false};
    return {valid:true,correct:Math.abs(value-question.answer)<=(question.tolerance??0),value};
  }
  throw new Error('Tipo de pregunta no compatible');
}
export function summarize(attempts) {
  const answers=attempts.flatMap(a=>a.responses);
  const xp=answers.filter(a=>a.correct).length*10;
  return {xp,level:1+Math.floor(xp/50),attempts:attempts.length,competencies:Object.keys(competencies).map(id=>{const rows=answers.filter(a=>a.competency===id);return {id,total:rows.length,correct:rows.filter(a=>a.correct).length};})};
}
export function validateChallenge(c) {
  if (!c || !c.id || !Number.isInteger(c.version) || !c.moduleId || !['demo','pilot'].includes(c.mode) || !Array.isArray(c.questions) || !c.questions.length) throw new Error('Banco de retos inválido');
  const ids=new Set();
  for (const question of c.questions) {
    validateQuestion(question);
    if (ids.has(question.id)) throw new Error('Pregunta duplicada');
    ids.add(question.id);
  }
  return c;
}

export function validateQuestion(question) {
  if (!question || typeof question.id !== 'string' || !question.id.trim() ||
      !Object.hasOwn(competencies, question.competency) ||
      typeof question.prompt !== 'string' || !question.prompt.trim() ||
      typeof question.feedback !== 'string' || !question.feedback.trim()) throw new Error('Pregunta inválida');
  if (question.type === 'choice') {
    if (!Array.isArray(question.options) || question.options.length < 2 ||
        question.options.some(option => typeof option?.id !== 'string' || !option.id ||
          typeof option.text !== 'string' || !option.text.trim()) ||
        new Set(question.options.map(option => option.id)).size !== question.options.length ||
        !question.options.some(option => option.id === question.answer)) throw new Error('Opciones inválidas');
  } else if (question.type === 'numeric') {
    if (!Number.isFinite(question.answer) || !Number.isFinite(question.tolerance ?? 0) ||
        (question.tolerance ?? 0) < 0) throw new Error('Respuesta numérica inválida');
  } else throw new Error('Tipo inválido');
}
