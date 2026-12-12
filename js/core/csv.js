const columns=['mode','student_code','attempt_id','module_id','challenge_id','challenge_version','started_at_utc','completed_at_utc','question_id','competency','response','correct','response_ms','xp',
    'question_version','bank_id','bank_version','variant_id','content','difficulty','parameters','question_snapshot',
    'attempt_kind','source_question_id','source_difficulty'];
export function csvCell(value){let s=String(value??'');if(/^[\s]*[=+@\-\t\r\n]/.test(s)&&typeof value!=='number')s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function toCSV(attempts) {
    const lines=[columns.map(csvCell).join(',')];
    for (const attempt of attempts) {
        for (const response of attempt.responses) {
            lines.push([
                attempt.mode, attempt.studentCode, attempt.id, attempt.moduleId, attempt.challengeId,
                attempt.challengeVersion, attempt.startedAt, attempt.completedAt, response.questionId,
                response.competency, response.value, response.correct ? 1 : 0, response.responseMs, response.correct ? 10 : 0,
                response.questionVersion, response.bankId, response.bankVersion, response.variantId, response.content,
                response.difficulty, JSON.stringify(response.parameters), JSON.stringify(response.questionSnapshot),
                response.attemptKind, response.sourceQuestionId, response.sourceDifficulty,
            ].map(csvCell).join(','));
        }
    }
    return '\uFEFF'+lines.join('\r\n')+'\r\n';
}
export function downloadCSV(attempts,student){const url=URL.createObjectURL(new Blob([toCSV(attempts)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`sigma-${student.mode}-${student.code}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
