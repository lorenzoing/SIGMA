import { csvCell } from './csv.js';
import { describeLearningSession } from './learning-sessions.js';

const sessionColumns = [
    'mode', 'student_id', 'module_id', 'session_id',
    'observed_started_at_utc', 'observed_completed_at_utc',
    'declared_goal', 'declared_practice_minutes', 'declared_review_minutes', 'declared_goal_assessment', 'declared_reflection',
    'interaction_guide_opens', 'interaction_attempts_started', 'interaction_retries_completed', 'interaction_transfers_completed',
    'observed_completed_attempt_ids', 'sync_pending',
];
const eventColumns = [
    'mode', 'student_id', 'module_id', 'session_id', 'event_id', 'category', 'kind',
    'occurred_at_utc', 'received_at_utc', 'attempt_id', 'attempt_kind', 'sync_pending',
];

function csv(columns, rows) {
    return '\uFEFF' + [columns, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function learningSessionCSVs(sessions, { mode } = {}) {
    if (!['demo', 'pilot'].includes(mode)) throw new TypeError('Modo de exportación requerido.');
    const summaryRows = [], eventRows = [];
    for (const session of sessions.filter(item => item.mode === mode)) {
        const { observed, declared, interactions, pending } = describeLearningSession(session);
        const key = [mode, session.studentId, session.moduleId, session.id];
        summaryRows.push([
            ...key, observed.startedAt, observed.completedAt, declared.goal, declared.practiceMinutes,
            declared.reviewMinutes, declared.goalAssessment, declared.reflection, interactions.guideOpens,
            interactions.attemptsStarted, interactions.retriesCompleted, interactions.transfersCompleted,
            observed.completedAttemptIds.join('|'), Number(pending),
        ]);
        for (const event of session.events) {
            const category = ['guide_opened', 'attempt_started'].includes(event.kind) ? 'interaction' : 'observed';
            eventRows.push([
                ...key, event.id, category, event.kind, event.occurredAt, event.receivedAt,
                event.payload.attemptId, event.payload.attemptKind, Number(event.pending),
            ]);
        }
    }
    return { sessions: csv(sessionColumns, summaryRows), events: csv(eventColumns, eventRows) };
}
