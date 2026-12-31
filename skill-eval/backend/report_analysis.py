"""Read-only projections, scoped to one attempt."""
from collections import Counter

from backend.common import required
from backend.quality import review


def checklist(cases, summary):
    """Only explicitly mapped assertions establish evidence for a dimension."""
    results = {item["case_id"]: item for item in (summary or {}).get("cases", [])}
    dimensions = {key: [] for key in ("output", "process", "artifact", "safety")}
    for case in cases:
        result = results.get(case["id"], {})
        grading = (result.get("raw") or {}).get("grading")
        assertions = grading.get("assertion_results") if isinstance(grading, dict) else []
        checks = {}
        if isinstance(assertions, list):
            for item in assertions:
                if isinstance(item, dict) and isinstance(item.get("text"), str):
                    checks.setdefault(item["text"], []).append(item)
        for dimension, names in case.get("checks", {}).items():
            missing, failed = [], []
            for name in names:
                rows = checks.get(name, [])
                if (len(rows) != 1 or rows[0].get("skipped") or type(rows[0].get("passed")) is not bool
                        or result.get("verdict") not in ("FAILED", "PASSED")):
                    missing.append(name)
                elif not rows[0]["passed"]:
                    failed.append(name)
            state = "FAILED" if failed else "REVIEW" if missing else "PASSED"
            dimensions[dimension].append(dict(id=case["id"], state=state, evidence=failed or missing or names))
    return dimensions


def reconcile(events, cases, summary, state):
    """The event stream is diagnostic. Never replace grades with log messages."""
    if state == "CANCELLED":
        return "cancelled"
    if state == "ACTIVE":
        return "running"
    if not events:
        return "missing"
    if state == "EXPIRED":
        return "incomplete"
    expected = {case["id"] for case in cases}
    reported = {item["case_id"]: item["raw"].get("status") for item in (summary or {}).get("cases", [])}
    started, completed = {}, {}
    invocation = events[0].get("invocation_id")
    for number, event in enumerate(events, 1):
        if event.get("protocol_version") != 1 or event.get("event_version") != 1:
            return "incomplete"
        if event.get("sequence_number") != number or not event.get("event"):
            return "incomplete"
        if not invocation or event.get("invocation_id") != invocation:
            return "conflict"
        name, data = event["event"], event.get("payload")
        if not isinstance(data, dict):
            return "incomplete"
        if name in ("run_started", "run_finished"):
            if name == "run_started" and (number != 1 or data.get("task_total") != len(expected)):
                return "conflict"
            if name == "run_finished" and number != len(events):
                return "conflict"
        if name not in ("case_started", "case_completed"):
            continue
        case_id = data.get("case_id")
        if not isinstance(case_id, str) or case_id not in expected or case_id in completed:
            return "conflict"
        identity = (data.get("task_id"), data.get("iteration"), data.get("configuration"))
        if not identity[0] or type(identity[1]) is not int or identity[1] < 1 or not identity[2]:
            return "incomplete"
        if name == "case_started":
            if case_id in started:
                return "conflict"
            started[case_id] = identity
        else:
            if case_id not in started:
                return "incomplete"
            status = data.get("status")
            if started.pop(case_id) != identity or status != reported.get(case_id):
                return "conflict"
            if status not in ("PASS", "FAIL", "SKIP", "ERROR"):
                return "incomplete"
            completed[case_id] = status
    if (events[0]["event"] != "run_started" or events[-1]["event"] != "run_finished"
            or events[-1].get("last_event") is not True or set(completed) != expected or started):
        return "incomplete"
    totals = events[-1]["payload"]
    counts = Counter(completed.values())
    if totals.get("status") != "COMPLETED" or totals.get("completed_tasks") != len(expected):
        return "conflict"
    for key, status in (("passed", "PASS"), ("failed", "FAIL"), ("skipped", "SKIP"), ("errored", "ERROR")):
        if type(totals.get(key)) is not int or totals.get(key) != counts[status]:
            return "conflict"
    return "verified"


def analysis(connection, task_id, attempt_id):
    row = required(connection.execute("""SELECT a.state,a.summary,t.input FROM attempts a
        JOIN tasks t ON t.id=a.task_id WHERE t.id=%s AND a.id=%s AND t.kind='evaluate'""",
        (task_id, attempt_id)).fetchone())
    cases = row["input"]["cases"]
    summary = review(row["summary"], row["input"])
    # Do not transfer log bodies, configuration data or prompts to the timeline.
    records = connection.execute("""SELECT payload-'payload' AS header,
        jsonb_build_object('task_id',payload#>'{payload,task_id}', 'case_id',payload#>'{payload,case_id}',
          'iteration',payload#>'{payload,iteration}', 'configuration',payload#>'{payload,configuration}',
          'duration_ms',payload#>'{payload,duration_ms}', 'status',payload#>'{payload,status}',
          'task_total',payload#>'{payload,task_total}', 'completed_tasks',payload#>'{payload,completed_tasks}',
          'passed',payload#>'{payload,passed}', 'failed',payload#>'{payload,failed}',
          'errored',payload#>'{payload,errored}', 'skipped',payload#>'{payload,skipped}') AS data
        FROM events WHERE attempt_id=%s ORDER BY sequence""", (attempt_id,)).fetchall()
    events = [dict(item["header"], payload=item["data"]) for item in records]
    timeline = []
    for event in events:
        name, data = event.get("event"), event["payload"]
        if name not in ("run_started", "case_started", "case_completed", "run_finished"):
            continue
        time = event.get("time")
        if not isinstance(time, str):
            time = None
        timeline.append(dict(event=name, time=time, case_id=data["case_id"] if isinstance(data["case_id"], str) else None,
                             status=data["status"] if isinstance(data["status"], str) else None,
                             duration_ms=data["duration_ms"] if type(data["duration_ms"]) is int else None))
    reconciliation = reconcile(events, cases, summary, row["state"])
    # An unaccepted receipt cannot establish successful checks, even if it contains PASS rows.
    accepted = summary if row["state"] == "COMPLETED" and summary and summary.get("execution_state") == "SUCCEEDED" else None
    return dict(checks=checklist(cases, accepted), timeline=timeline, reconciliation=reconciliation)
