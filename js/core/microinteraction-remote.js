import { createAcademicRequest } from './learning-session-remote.js';

function fromRow(row) {
    return {
        id: `${row.module_id}:${row.stage}`, studentId: row.student_id, mode: row.mode, moduleId: row.module_id,
        order: row.stage, levelId: row.level_id, moment: row.moment, dimension: row.dimension,
        definitionId: row.definition_id, version: row.version, format: row.format,
        state: row.state, optionIds: row.option_ids, presentedAt: new Date(row.presented_at).toISOString(),
        resolvedAt: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
        receivedAt: row.received_at, pending: false,
    };
}

export async function microinteractionRemote(client, student, signal) {
    const request = await createAcademicRequest(client, student, signal);
    return {
        async push(record) {
            const result = await request(client.rpc('sigma_save_microinteraction', { p_record: {
                student_id: student.id, mode: student.mode, module_id: record.moduleId,
                stage: record.order, level_id: record.levelId, moment: record.moment, dimension: record.dimension,
                definition_id: record.definitionId, version: record.version, format: record.format,
                state: record.state, option_ids: record.optionIds, presented_at: record.presentedAt,
                resolved_at: record.resolvedAt,
            } }).single());
            const confirmed = fromRow(result);
            if (confirmed.id !== record.id) throw new Error('Etapa remota inesperada.');
            return confirmed;
        },
        async list() {
            const records = [];
            for (let offset = 0; ; offset += 100) {
                const rows = await request(client.from('learning_microinteractions').select('*')
                    .eq('student_id', student.id).eq('mode', student.mode)
                    .order('module_id').order('stage').range(offset, offset + 99));
                records.push(...rows.map(fromRow));
                if (rows.length < 100) return records;
            }
        },
    };
}
