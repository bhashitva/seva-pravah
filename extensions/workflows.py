"""Versioned Vedic workflow steps, executed only for a Bhash-authorized transition."""
from copy import deepcopy
from .data import columns, fail


def definition(step, workflow, operation):
    context = {**workflow, 'step_position': step['position'], 'step_name': step['name'],
               'after_step': step['after_step'], 'mode': step['mode']}
    return {'id': f"flow:{workflow['flow_id']}:{workflow['path_position']}:{step['position']}",
            'version': int(workflow['version']), 'name': step['name'], 'source': step['source'],
            'table': 'records', 'operation': operation, 'timing': 'after', 'target': 'server',
            'mode': step['mode'], 'workflow': context}


def current_record(engine, current):
    row = engine.db.execute('SELECT * FROM records WHERE id=?', (current['id'],)).fetchone()
    cols = columns(engine.db, 'records')
    result = {k: bool(v) if cols[k]['type'] == 'boolean' and v is not None else v
              for k, v in dict(row).items()}
    result['team'] = current.get('team', '')
    return result


def execute_steps(engine, workflow, operation, inputs, current, previous):
    if not workflow or operation not in ['create', 'approve']:
        return current
    steps = [dict(row) for row in engine.metadata.execute(
        'SELECT * FROM flow_path_scripts WHERE flow_id=? AND version=? AND path_position=? '
        'ORDER BY after_step,position',
        (workflow['flow_id'], workflow['version'], workflow['path_position']))]
    if not steps:
        return current
    # These rows are the result of the still-uncommitted Bhash transition. Overlay
    # them without emitting SQL plans: Bhash already wrote the authoritative rows.
    identity = current['id']
    for table in ['record_flows', 'record_flow_paths', 'record_approval_steps', 'approvals']:
        engine.access.ensure(table)
    engine.db.execute('INSERT OR REPLACE INTO record_flows VALUES (?,?,?)', (identity, workflow['flow_id'], workflow['version']))
    engine.db.execute('INSERT OR REPLACE INTO record_flow_paths VALUES (?,?,?,?,?,?)',
                      (identity, workflow['flow_id'], workflow['version'], workflow['path_position'], workflow['path_name'], workflow['work_team']))
    engine.db.execute('DELETE FROM record_approval_steps WHERE record_id=?', (identity,))
    for step in workflow.get('approval_steps', []):
        engine.db.execute('INSERT INTO record_approval_steps VALUES (?,?,?,?,?,?,?,?)',
                          (identity, step['position'], step['name'], step['team'], step['status'], step['reviewer'], step['reason'], step['decided']))
    engine.db.execute('DELETE FROM approvals WHERE record_id=?', (identity,))
    if workflow.get('approval'):
        a = workflow['approval']
        engine.db.execute('INSERT INTO approvals VALUES (?,?,?,?)', (identity, a['status'], a['reviewer'], a['reason']))
    current = current_record(engine, current)
    engine.access.ensure('record_flow_scripts')
    identity = current['id']
    if operation == 'create':
        for step in steps:
            engine.access.execute(
                "INSERT INTO record_flow_scripts(record_id,position,name,after_step,mode,state) VALUES (?,?,?,?,?,'waiting')",
                [identity, step['position'], step['name'], step['after_step'], step['mode']], 1)
        boundary = 0
    elif inputs.get('status') == 'rejected':
        count = engine.db.execute("SELECT count(*) FROM record_flow_scripts WHERE record_id=? AND state='waiting'", (identity,)).fetchone()[0]
        if count:
            engine.access.execute("UPDATE record_flow_scripts SET state='skipped' WHERE record_id=? AND state='waiting'", [identity], count)
        return current
    elif inputs.get('status') == 'approved':
        boundary = int(workflow['approved_position'])
    else:
        return current
    for step in steps:
        if step['after_step'] != boundary:
            continue
        receipt = engine.db.execute('SELECT state FROM record_flow_scripts WHERE record_id=? AND position=?', (identity, step['position'])).fetchone()
        if not receipt or receipt['state'] != 'waiting':
            fail('Workflow script step already advanced; refresh the ticket', 409)
        rule = definition(step, workflow, operation)
        if step['mode'] == 'sync':
            original = deepcopy(current)
            result = engine.evaluate(rule, current, previous)
            if result != original:
                fail('Workflow-step current is read-only; use CRUD capabilities')
            current = current_record(engine, current)
            state, job = 'succeeded', None
        else:
            job = engine.enqueue_rule(rule, 'records', operation, current, previous)
            state = 'queued'
        engine.access.execute('UPDATE record_flow_scripts SET state=?,job_id=? WHERE record_id=? AND position=? AND state=\'waiting\'',
                              [state, job, identity, step['position']], 1)
    return current


def job_rule(db, job, payload):
    """Reload immutable source; never trust executable source from a queued payload."""
    workflow = payload.get('workflow', {})
    origin = payload['current']['id']
    snapshot = db.execute('SELECT * FROM record_flow_paths WHERE record_id=?', (origin,)).fetchone()
    if not snapshot or any(str(snapshot[k]) != str(workflow.get(k)) for k in ['flow_id', 'version', 'path_position']):
        fail('Workflow job does not match the ticket snapshot')
    if job['version'] != snapshot['version']:
        fail('Workflow job version does not match the ticket snapshot')
    step = db.execute('SELECT * FROM flow_path_scripts WHERE flow_id=? AND version=? AND path_position=? AND position=?',
                      (snapshot['flow_id'], job['version'], snapshot['path_position'], workflow.get('step_position'))).fetchone()
    if not step:
        fail('Published workflow script not found')
    rule = definition(dict(step), workflow, payload['operation'])
    receipt = db.execute('SELECT job_id FROM record_flow_scripts WHERE record_id=? AND position=?', (origin, step['position'])).fetchone()
    if rule['id'] != job['rule_id'] or not receipt or receipt['job_id'] != job['id']:
        fail('Workflow job receipt mismatch')
    return rule


def job_receipt(db, job, state):
    if job['rule_id'].startswith('flow:'):
        db.execute('UPDATE record_flow_scripts SET state=? WHERE job_id=?', (state, job['id']))
