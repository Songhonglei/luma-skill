"""Evaluation projections shared by history, statistics and comparison."""
from fastapi import HTTPException

from worker.results import summarize


def review(summary, frozen):
    if not summary or summary.get("quality_version") == 2 or summary.get("verdict") not in ("PASSED", "FAILED"):
        return summary
    # Recheck older verdicts from retained evidence, never update the receipt.
    rows = [case.get("raw") for case in (summary.get("cases") or []) if isinstance(case, dict)]
    ids = [case["id"] for case in frozen.get("cases", [])]
    if not ids or len(ids) != len(set(ids)) or summary.get("unexpected_cases"):
        return {**summary, "quality_version": 2, "verdict": "INCOMPLETE", "reason": "历史案例清单不完整"}
    result = summarize({"case_results": rows}, ids, summary.get("exit_code"))
    if (result["verdict"] != summary["verdict"] or summary.get("execution_state") != "SUCCEEDED" or
            any(result[k] != summary.get(k) for k in ("expected", "passed", "failed"))):
        return {**summary, "quality_version": 2, "cases": result["cases"], "passed": result["passed"], "failed": result["failed"],
                "verdict": "INCOMPLETE", "reason": result["reason"] or "历史判分与明细不一致"}
    return summary


def conclusion(summary):
    if not summary:
        return "ERROR"
    if summary.get("verdict") in ("PASSED", "FAILED") and summary.get("execution_state") == "SUCCEEDED":
        return summary["verdict"]
    legacy_error = not summary.get("quality_version") and summary.get("reason")
    cases = summary.get("cases") or []
    if summary.get("execution_error") or summary.get("exit_code") not in (0, 1, None) or legacy_error or any(
            isinstance(case, dict) and isinstance(case.get("raw"), dict) and case["raw"].get("status") == "ERROR"
            for case in cases):
        return "ERROR"
    return "REVIEW"


def save_outcome(connection, attempt_id, summary):
    connection.execute(
        "INSERT INTO evaluation_outcomes VALUES(%s,%s) ON CONFLICT DO NOTHING",
        (attempt_id, conclusion(summary)))


def index_history(connection):
    with connection.cursor(name="quality_history") as cursor:
        cursor.execute("""SELECT a.id,a.summary,t.input FROM attempts a JOIN tasks t ON t.id=a.task_id
            WHERE t.kind='evaluate' AND a.state='COMPLETED'
              AND NOT EXISTS (SELECT 1 FROM evaluation_outcomes o WHERE o.attempt_id=a.id)""")
        cursor.itersize = 32
        for row in cursor:
            save_outcome(connection, row["id"], review(row["summary"], row["input"]))


def compare(current, previous):
    differences, missing = [], []
    if current.get("version") == previous.get("version") and current.get("source") != previous.get("source"):
        differences.append("Skill 源码")
    for key, label in (("suite_blob", "评测集内容"), ("engine", "引擎"), ("skill_up_version", "skill-up 版本"),
                       ("cli", "Agent CLI 版本"), ("model", "请求模型"), ("connection", "模型连接"),
                       ("timeout", "任务时限"), ("actual", "实际模型")):
        if not current[key] or not previous[key]:
            missing.append(label)
        elif current[key] != previous[key]:
            differences.append(label)
    return differences, missing


def compare_versions(connection, task_id, baseline, attempt_id):
    # Only completed attempts can supply a baseline. A manual retry keeps previous evidence.
    sql = """SELECT t.id, t.skill_id, t.input->>'skill_name' AS skill_name, a.id AS attempt_id,a.number,a.finished_at,
        t.input->>'timeout_seconds' AS timeout,t.input->>'source_digest' AS source,
        coalesce(t.input->>'technical'='true',false) AS technical,
        extract(epoch from a.finished_at-a.created_at)::float AS seconds,
        a.summary#>'{usage,overall_tokens}' AS tokens,
        t.input->>'skill_revision' AS revision,t.input->>'set_revision' AS set_revision,
        t.input->>'skill_version_id' AS version,t.input->>'suite_blob' AS suite_blob,
        t.input->>'engine' AS engine,t.input->>'skill_up_version' AS skill_up_version,
        t.input#>>'{model,name}' AS model,t.input#>>'{model,connection_fingerprint}' AS connection,
        a.summary#>>'{observed_configuration,version}' AS cli,a.summary->>'actual_model' AS actual
        FROM tasks t JOIN attempts a ON t.id=a.task_id JOIN evaluation_outcomes o ON o.attempt_id=a.id
        WHERE o.outcome IN ('PASSED','FAILED') """
    current = connection.execute(sql + "AND t.id=%s AND a.id=coalesce(%s,t.current_attempt_id)",
                                 (task_id, attempt_id)).fetchone()
    if not current:
        raise HTTPException(404, "本次执行没有有效结论")
    history = connection.execute(sql + """AND t.skill_id=%s AND a.id<>%s AND a.finished_at<=%s
        ORDER BY a.finished_at DESC,a.id DESC""",
        (current["skill_id"], current["attempt_id"], current["finished_at"])).fetchall()

    def priority(row):
        differences, missing = compare(current, row)
        return (bool(row["technical"]) != bool(current["technical"]), bool(differences),
                bool(missing), row["version"] == current["version"])

    ordered = sorted(history, key=priority)

    def public(row):
        return {key: row[key] for key in ("id", "skill_name", "attempt_id", "revision", "number", "finished_at",
                                         "set_revision", "model", "actual", "cli", "seconds", "tokens", "technical", "timeout", "skill_up_version")}

    result = {"current": public(current), "options": [public(row) for row in ordered]}
    if not ordered:
        return result
    previous = next((row for row in ordered if row["attempt_id"] == baseline), None) if baseline else ordered[0]
    if not previous:
        raise HTTPException(404, "对照版本已变化，请刷新")
    reasons, missing = compare(current, previous)
    technical = current["technical"] or previous["technical"]
    if technical:
        qualification = "technical"
    elif reasons:
        qualification = "incomparable"
    elif missing:
        qualification = "insufficient"
    else:
        qualification = "comparable"
    result.update(previous=public(previous), reasons=reasons, missing=missing, qualification=qualification)
    if reasons and not technical:
        return result
    cases = {}
    for row in (previous, current):
        data = connection.execute("""SELECT t.input->'cases' AS frozen,a.summary->'cases' AS results
            FROM attempts a JOIN tasks t ON t.id=a.task_id WHERE a.id=%s""", (row["attempt_id"],)).fetchone()
        outcomes = {item["case_id"]: item["verdict"] for item in data["results"]}
        if (len(outcomes) != len(data["results"]) or len(outcomes) != len(data["frozen"])
                or set(outcomes) != {item["id"] for item in data["frozen"]}
                or set(outcomes.values()) - {"PASSED", "FAILED"}):
            result.update(qualification="insufficient", missing=[*missing, "有效案例"])
            return result
        cases[row["attempt_id"]] = outcomes
    before, after = cases[previous["attempt_id"]], cases[current["attempt_id"]]
    if before.keys() != after.keys():
        result.update(qualification="incomparable", reasons=[*reasons, "案例编号"])
        return result
    result["rows"] = [{"id": item["id"], "title": item["title"], "before": before[item["id"]],
                       "after": after[item["id"]]} for item in data["frozen"]]
    return result
