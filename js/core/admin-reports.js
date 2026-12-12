import { csvCell } from './csv.js';
import { levelBoundaries } from './module-walkthrough.js';
import { moduleCompleted, routeChallengeId } from './route-access.js';
import { describeLearningSession } from './learning-sessions.js';

const datasets = ['participants', 'attempts', 'sessions', 'events', 'microinteractions'];
const kinds = ['first', 'retry', 'transfer'];
const unique = (rows, key = row => row.id) => [...new Map(rows.map(row => [key(row), row])).values()];
const microKey = row => JSON.stringify([row.student_id, row.mode, row.module_id, row.stage]);
const value = item => item !== null && typeof item === 'object' ? JSON.stringify(item) : item;
const kindOf = row => kinds.includes(row.responses[0]?.attemptKind) ? row.responses[0].attemptKind : null;

export async function loadAcademicReport(request, filters, catalog, { signal, exporting = false, sources = datasets } = {}) {
    const result = Object.fromEntries(datasets.map(name => [name, []]));
    for (const dataset of sources) {
        let cursor = null;
        do {
            signal?.throwIfAborted();
            const page = await request({
                p_dataset: dataset, p_mode: filters.mode, p_code: filters.code || null,
                p_module: filters.module || null, p_from: filters.from || null, p_until: filters.until || null,
                p_cursor: cursor, p_export: exporting,
            }, signal);
            signal?.throwIfAborted();
            if (!Array.isArray(page?.rows) || (page.cursor !== null &&
                (typeof page.cursor !== 'string' || (cursor !== null && page.cursor <= cursor)))) {
                throw new Error('El servidor devolvió una página de resultados inválida.');
            }
            result[dataset].push(...page.rows);
            cursor = page.cursor;
        } while (cursor !== null);
    }
    return buildAcademicReport(result, filters, catalog);
}

function describeAttempt(row, filters, catalog) {
    const kind = kindOf(row);
    if (filters.kind && kind !== filters.kind) return null;
    const publication = catalog.challenges.find(challenge => challenge.mode === filters.mode &&
        challenge.id === row.challenge_id && challenge.moduleId === row.module_id &&
        challenge.version === row.challenge_version);
    const expected = publication?.blueprint?.length ?? publication?.questions?.length;
    const boundaries = kind === 'transfer' ? null : levelBoundaries(publication);
    const module = catalog.modules.find(item => item.id === row.module_id && routeChallengeId(item) === row.challenge_id);
    const completed = module && expected ? moduleCompleted(module, [{
        mode: filters.mode, moduleId: row.module_id, challengeId: row.challenge_id,
        challengeVersion: row.challenge_version, completedAt: row.completed_at, responses: row.responses,
    }], filters.mode, catalog.challenges) : null;
    const responses = row.responses.map((response, index) => ({
        ...response, position: index + 1,
        level: boundaries?.find(boundary => index < boundary.end)?.levelId ?? null,
    })).filter(response => (!filters.level || response.level === Number(filters.level)) &&
        (!filters.competency || response.competency === filters.competency) &&
        (!filters.difficulty || response.difficulty === filters.difficulty));
    if ((filters.level || filters.competency || filters.difficulty) && !responses.length) return null;
    const levels = completed && boundaries
        ? [...new Set(responses.map(response => response.level).filter(Number.isInteger))] : [];
    return { ...row, responses, kind, completed, levels, levelTraceable: Boolean(boundaries), metrics: responseMetrics(responses) };
}

export function responseMetrics(responses) {
    const evaluated = responses.filter(response => typeof response.correct === 'boolean');
    const correct = evaluated.filter(response => response.correct).length;
    const timed = responses.filter(response => Number.isFinite(response.responseMs) && response.responseMs >= 0);
    return {
        responses: responses.length, evaluated: evaluated.length,
        correct: evaluated.length ? correct : null,
        errors: evaluated.length ? evaluated.length - correct : null,
        percent: evaluated.length ? 100 * correct / evaluated.length : null,
        timeMs: timed.length ? timed.reduce((sum, response) => sum + response.responseMs, 0) : null,
        timeObservations: timed.length,
        xp: evaluated.length ? correct * 10 : null,
    };
}

function groupResponses(attempts) {
    const groups = new Map();
    for (const attempt of attempts) {
        for (const response of attempt.responses) {
            const module = attempt.module_id;
            const competency = response.competency;
            const difficulty = response.difficulty;
            const dimensions = [
                ['module', module, null, null], ['competency', null, competency, null],
                ['difficulty', null, null, difficulty], ['combined', module, competency, difficulty],
            ];
            for (const code of attempt.code ? [null, attempt.code] : [null]) {
                for (const dimension of dimensions) {
                    const key = JSON.stringify([code, ...dimension]);
                    if (!groups.has(key)) groups.set(key, { code, dimension, responses: [] });
                    groups.get(key).responses.push(response);
                }
            }
        }
    }
    return [...groups.values()].map(({ code, dimension: [group, module, competency, difficulty], responses }) =>
        ({ code, group, module, competency, difficulty, ...responseMetrics(responses) }));
}

function countKinds(attempts) {
    return {
        ...Object.fromEntries(kinds.map(kind => [kind, attempts.filter(attempt => attempt.kind === kind).length])),
        unknown: attempts.filter(attempt => !attempt.kind).length,
    };
}

export function buildAcademicReport(raw, filters, catalog) {
    const attempts = unique(raw.attempts).map(row => describeAttempt(row, filters, catalog)).filter(Boolean)
        .sort((a, b) => (Date.parse(a.completed_at) || 0) - (Date.parse(b.completed_at) || 0) || a.id.localeCompare(b.id));
    const events = unique(raw.events);
    const sessions = unique(raw.sessions);
    const microinteractions = unique(raw.microinteractions, microKey)
        .filter(row => !filters.level || row.level_id === Number(filters.level));
    const activity = new Set([...attempts, ...sessions, ...events, ...microinteractions].map(row => row.student_id));
    const byStudent = new Map();
    for (const attempt of attempts) {
        if (!byStudent.has(attempt.student_id)) byStudent.set(attempt.student_id, []);
        byStudent.get(attempt.student_id).push(attempt);
    }
    const participants = unique(raw.participants).map(row => {
        const history = byStudent.get(row.id) ?? [];
        const completed = history.filter(attempt => attempt.completed);
        return {
            ...row, activity: activity.has(row.id), attempts: history.length,
            modules: history.some(attempt => attempt.completed !== null)
                ? new Set(completed.map(attempt => attempt.module_id)).size : null,
            levels: history.some(attempt => attempt.levelTraceable)
                ? new Set(completed.flatMap(attempt => attempt.levels.map(level => JSON.stringify([attempt.module_id, level])))).size : null,
            ...countKinds(history), ...responseMetrics(history.flatMap(attempt => attempt.responses)),
        };
    });
    const bySession = new Map();
    for (const event of events) {
        if (!bySession.has(event.session_id)) bySession.set(event.session_id, []);
        bySession.get(event.session_id).push(event);
    }
    const describedSessions = sessions.map(session => {
        const related = (bySession.get(session.id) ?? []).map(event => ({ ...event, occurredAt: event.occurred_at }));
        const { declared, interactions, observed } = describeLearningSession({ events: related });
        const elapsed = Date.parse(session.completed_at) - Date.parse(session.started_at);
        return { ...session, declared, interactions, observed,
            elapsedMs: Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null,
            guides: interactions.guideOpens };
    });
    const totals = {
        registered: participants.length, active: participants.filter(row => row.activity).length,
        modules: sumAvailable(participants, 'modules'), levels: sumAvailable(participants, 'levels'),
        attempts: attempts.length, ...responseMetrics(attempts.flatMap(attempt => attempt.responses)),
        ...countKinds(attempts),
        guides: events.filter(event => event.kind === 'guide_opened').length,
        skipped: microinteractions.filter(row => row.state === 'skipped').length,
    };
    return { mode: filters.mode, totals, participants, attempts, groups: groupResponses(attempts),
        sessions: describedSessions, events, microinteractions };
}

function sumAvailable(rows, key) {
    const known = rows.filter(row => row[key] !== null);
    return known.length ? known.reduce((sum, row) => sum + row[key], 0) : null;
}

export const reportExports = {
    participants: 'Participantes y resumen', attempts: 'Intentos', responses: 'Respuestas por pregunta',
    groups: 'Competencias y módulos', sessions: 'Sesiones', events: 'Eventos', microinteractions: 'Microinteracciones',
};
export const exportSources = {
    participants: datasets, attempts: ['attempts'], responses: ['attempts'], groups: ['attempts'],
    sessions: ['sessions', 'events'], events: ['events'], microinteractions: ['microinteractions'],
};

const metricKeys = ['responses','evaluated','correct','errors','percent','timeMs','timeObservations','xp'];
const metrics = row => metricKeys.map(key => row[key]);
const attemptKey = ['code','student_id','module_id','id','challenge_id','challenge_version','started_at','completed_at','created_at','kind'];
const fields = (row, keys) => keys.map(key => row[key]);
const sessionKey = ['code','student_id','module_id','id','started_at','completed_at'];
const eventKey = ['code','student_id','module_id','session_id','id','kind','occurred_at','received_at'];
const microFields = ['code','student_id','module_id','stage','level_id','moment','dimension','definition_id',
    'version','format','state','option_ids','presented_at','resolved_at','received_at'];
const responseFields = ['position','level','questionId','questionVersion','bankId','bankVersion','variantId','competency',
    'content','difficulty','parameters','value','answer','correct','responseMs','attemptKind','sourceQuestionId','sourceDifficulty'];

export function academicReportCSV(report, dataset) {
    let columns, rows;
    switch (dataset) {
        case 'participants':
            columns = ['row_type','code','student_id','active_profile','has_activity','registered','with_activity',
                'attempts','modules_completed','levels_completed',...kinds,'unknown',...metricKeys];
            rows = [
                ['summary',null,null,null,null,report.totals.registered,report.totals.active,report.totals.attempts,
                    report.totals.modules,report.totals.levels,...fields(report.totals,[...kinds,'unknown']),...metrics(report.totals)],
                ...report.participants.map(row => ['participant',row.code,row.id,row.active,row.activity,null,null,row.attempts,
                    row.modules,row.levels,...fields(row,[...kinds,'unknown']),...metrics(row)]),
            ];
            break;
        case 'attempts':
            columns = [...attemptKey,'module_completed','completed_levels',...metricKeys];
            rows = report.attempts.map(row => [...fields(row,attemptKey),row.completed,row.levels,...metrics(row.metrics)]);
            break;
        case 'responses':
            columns = [...attemptKey,...responseFields];
            rows = report.attempts.flatMap(row => row.responses.map(response => [...fields(row,attemptKey),...fields(response,responseFields)]));
            break;
        case 'groups':
            columns = ['code','group','module','competency','difficulty',...metricKeys];
            rows = report.groups.map(row => [row.code,row.group,row.module,row.competency,row.difficulty,...metrics(row)]);
            break;
        case 'sessions':
            columns = [...sessionKey,'observed_elapsed_ms','interaction_guide_opens','interaction_attempts_started',
                'interaction_retries_completed','interaction_transfers_completed','observed_completed_attempt_ids',
                'declared_goal','declared_practice_minutes',
                'declared_review_minutes','declared_goal_assessment','declared_reflection'];
            rows = report.sessions.map(row => [...fields(row,sessionKey),row.elapsedMs,row.guides,
                row.interactions.attemptsStarted,row.interactions.retriesCompleted,row.interactions.transfersCompleted,
                row.observed.completedAttemptIds.join('|'),row.declared.goal,row.declared.practiceMinutes,row.declared.reviewMinutes,
                row.declared.goalAssessment,row.declared.reflection]);
            break;
        case 'events':
            columns = [...eventKey,'category','attempt_id','attempt_kind','declared_goal','declared_practice_minutes',
                'declared_review_minutes','declared_goal_assessment','declared_reflection'];
            rows = report.events.map(row => [...fields(row,eventKey),
                ['guide_opened','attempt_started'].includes(row.kind) ? 'interaction' : 'observed',
                row.payload.attemptId,row.payload.attemptKind,row.payload.goal,row.payload.practiceMinutes,row.payload.reviewMinutes,
                row.payload.goalAssessment,row.payload.reflection]);
            break;
        case 'microinteractions':
            columns = microFields;
            rows = report.microinteractions.map(row => fields(row,microFields));
            break;
        default: throw new TypeError('Formato de reporte no disponible.');
    }
    return '\uFEFF' + [['mode',...columns], ...rows.map(row => [report.mode,...row])]
        .map(row => row.map(cell => csvCell(value(cell))).join(',')).join('\r\n') + '\r\n';
}
