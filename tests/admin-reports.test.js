import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { academicReportCSV, buildAcademicReport, loadAcademicReport, reportExports } from '../js/core/admin-reports.js';

const challenges = JSON.parse(readFileSync(new URL('../data/challenges.json', import.meta.url)));
const modules = JSON.parse(readFileSync(new URL('../data/modules.json', import.meta.url)));
const publication = challenges.find(challenge => challenge.levels?.length === 3);
const catalog = { challenges, modules };
const filter = { mode:'demo' };
const responses = publication.blueprint.map((slot, index) => ({
    ...slot, questionId:'q' + index, questionVersion:2, variantId:'v2',
    parameters:{ n:2 }, answer:2, value:index === 0 ? '=2+2' : 2,
    attemptKind:'first', correct:index > 0, responseMs:index === 0 ? 0 : null,
}));
const row = {
    id:'a', student_id:'s', code:'DEMO-T', module_id:publication.moduleId, challenge_id:publication.id,
    challenge_version:publication.version, completed_at:'2026-01-02T10:00:00Z', responses,
};
const transfer = { ...row, id:'b', responses:[{ ...responses[0], attemptKind:'transfer' }] };
const raw = {
    participants:[{ id:'s',code:'DEMO-T',active:true },{ id:'empty',code:'DEMO-E',active:true }],
    attempts:[row,row,transfer],
    sessions:[{ id:'l',student_id:'s',code:'DEMO-T',started_at:'2026-01-02T10:00:00Z',completed_at:'2026-01-02T10:01:00Z' }],
    events:[{ id:'e1',session_id:'l',student_id:'s',kind:'started',payload:{ goal:'=texto',practiceMinutes:0 } },
        { id:'e2',session_id:'l',student_id:'s',kind:'guide_opened',payload:{} }],
    microinteractions:[{ student_id:'s',mode:'demo',module_id:publication.moduleId,stage:3,level_id:2,state:'skipped' }],
};

test('counts unique evidence, progression, transfer and missing measurements separately', () => {
    const report = buildAcademicReport(raw,filter,catalog);
    assert.equal(report.totals.registered,2);
    assert.equal(report.totals.active,1);
    assert.equal(report.totals.attempts,2);
    assert.equal(report.totals.errors,2);
    assert.equal(report.totals.xp,(responses.length - 1) * 10);
    assert.equal(report.totals.percent,(responses.length - 1) / (responses.length + 1) * 100);
    assert.equal(report.totals.timeMs,0);
    assert.equal(report.totals.timeObservations,2);
    assert.equal(report.totals.modules,1);
    assert.equal(report.totals.levels,3);
    assert.equal(report.totals.transfer,1);
    assert.equal(report.totals.skipped,1);
    assert.equal(report.participants[1].percent,null);
    assert.equal(report.sessions[0].elapsedMs,60000);
    assert.equal(report.sessions[0].declared.practiceMinutes,0);
    assert.equal(report.sessions[0].guides,1);
    assert.equal(report.groups.find(group => group.group === 'module' && group.code === null).responses,responses.length + 1);

    const scoped = buildAcademicReport(raw,{ ...filter,level:'2',kind:'first' },catalog);
    assert.equal(scoped.totals.levels,1);
    assert.equal(scoped.totals.attempts,1);
    assert.equal(scoped.totals.responses,publication.levels[1].blueprint.length);
    assert.equal(scoped.totals.timeMs,null);
    assert.equal(scoped.totals.xp,10 * scoped.totals.responses);
});

test('reads every export page, keeps filters and protects CSV with a BOM and escaped formulas', async () => {
    const calls = [];
    const report = await loadAcademicReport(async payload => {
        calls.push(payload);
        return { rows:payload.p_cursor ? [row,transfer] : [row], cursor:payload.p_cursor ? null : 'a' };
    },{ ...filter,code:'DEMO-T' },catalog,{ exporting:true,sources:['attempts'] });
    assert.equal(calls.length,2);
    assert.ok(calls.every(call => call.p_mode === 'demo' && call.p_code === 'DEMO-T' && call.p_export));
    assert.equal(report.attempts.length,2);
    const csv = academicReportCSV(report,'responses');
    assert.match(csv,/^\uFEFF"mode","code"/);
    assert.match(csv,/"'=2\+2"/);
    assert.match(csv,/"variantId".*"parameters".*"answer"/);
    assert.equal(csv.trimEnd().split('\r\n').length,responses.length + 2);
    const complete = buildAcademicReport(raw,filter,catalog);
    for (const dataset of Object.keys(reportExports)) assert.ok(academicReportCSV(complete,dataset).startsWith('\uFEFF'));
    assert.match(academicReportCSV(complete,'participants'),/"demo","summary".*\r\n"demo","participant"/);
    assert.match(academicReportCSV(complete,'sessions'),/"'=texto","0"/);
});

test('an aborted request cannot advance pagination or return report content', async () => {
    const controller = new AbortController();
    await assert.rejects(loadAcademicReport(async () => {
        controller.abort();
        return { rows:[row],cursor:'a' };
    },filter,catalog,{ signal:controller.signal,sources:['attempts'] }), { name:'AbortError' });
});
