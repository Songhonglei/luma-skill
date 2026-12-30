"""Map real 0.14.0 reports without confusing execution status and evaluation verdict."""
import re
from collections.abc import Iterable
from typing import Any


def evaluation_report_path(names: Iterable[str]) -> str | None:
    """Only engine report roots count; case workspace JSON is user output."""
    reports = [name for name in names if name == "result.json" or
               re.fullmatch(r"iteration-[1-9][0-9]*/result\.json", name)]
    return reports[0] if len(reports) == 1 else None


def grade_case(row: dict) -> tuple[str, str]:
    state = row.get("status")
    if state not in ("PASS", "FAIL"):
        detail = row.get("error") or row.get("reason")
        if state in ("SKIP", "SKIPPED"):
            return "INCOMPLETE", "案例已跳过"
        return "INCOMPLETE", str(detail or ("案例执行异常" if state == "ERROR" else "案例状态未知"))
    grade = row.get("grading")
    assertions = grade.get("assertion_results") if isinstance(grade, dict) else None
    if not isinstance(assertions, list) or not assertions:
        return "INCOMPLETE", "缺少有效判分断言"
    executed = []
    for assertion in assertions:
        if (not isinstance(assertion, dict) or not isinstance(assertion.get("passed"), bool)
                or not isinstance(assertion.get("text"), str) or not assertion["text"].strip()
                or not isinstance(assertion.get("skipped", False), bool)):
            return "INCOMPLETE", "断言格式异常"
        if assertion.get("skipped"):
            if assertion["passed"]:
                return "INCOMPLETE", "跳过的断言被标为通过"
        else:
            executed.append(assertion["passed"])
    # A failed precondition can legitimately skip later assertions.
    if all(executed) and len(executed) < len(assertions):
        return "INCOMPLETE", "存在未执行的断言"
    if state != grade.get("status") or state != ("PASS" if all(executed) else "FAIL"):
        return "INCOMPLETE", "案例状态与断言结果不一致"
    return ("PASSED" if state == "PASS" else "FAILED"), ""


def summarize(raw: dict[str, Any] | None, frozen_ids: list[str], exit_code: int | None) -> dict:
    if not frozen_ids or len(set(frozen_ids)) != len(frozen_ids):
        raise ValueError("Frozen case list must be nonempty and unique")
    raw = raw if isinstance(raw, dict) else {}
    reports = raw.get("case_results", [])
    if not isinstance(reports, list):
        reports = []
    indexed = {}
    malformed = False
    for row in reports:
        if not isinstance(row, dict) or not isinstance(row.get("case_id"), str):
            malformed = True
            continue
        indexed.setdefault(row["case_id"], []).append(row)
    extras = sorted(indexed.keys() - set(frozen_ids))
    cases = []
    for case_id in frozen_ids:
        matches = indexed.get(case_id, [])
        row = matches[0] if len(matches) == 1 else {}
        if not matches:
            status, reason = "INCOMPLETE", "缺少案例结果"
        elif len(matches) > 1:
            status, reason = "INCOMPLETE", "案例结果重复"
        else:
            status, reason = grade_case(row)
        cases.append({"case_id": case_id, "verdict": status, "reason": reason, "raw": row})
    issues = []
    if malformed:
        issues.append("存在无效案例记录")
    if extras:
        issues.append(f"多返回 {len(extras)} 个案例")
    incomplete_cases = [case for case in cases if case["verdict"] == "INCOMPLETE"]
    if incomplete_cases:
        issues.append(f"{len(incomplete_cases)} 个案例未完成")
    # A nonzero CLI exit is expected for assertion failures, but not for an all-PASS report.
    if exit_code not in (0, 1) or (exit_code == 1 and all(c["verdict"] == "PASSED" for c in cases)):
        issues.append(f"执行退出码异常（{exit_code}）")
    incomplete = bool(issues)
    verdict = ("INCOMPLETE" if incomplete else
               "FAILED" if any(c["verdict"] == "FAILED" for c in cases) else "PASSED")
    observed = raw.get("observed_configuration") if isinstance(raw.get("observed_configuration"), dict) else {}
    return {"execution_state": "FAILED" if incomplete else "SUCCEEDED", "verdict": verdict,
            "reason": "，".join(issues), "quality_version": 2,
            "expected": len(frozen_ids), "passed": sum(c["verdict"] == "PASSED" for c in cases),
            "failed": sum(c["verdict"] == "FAILED" for c in cases), "cases": cases,
            "unexpected_cases": extras, "exit_code": exit_code,
            "requested_configuration": (raw or {}).get("requested_configuration"),
            "observed_configuration": observed,
            "actual_model": observed.get("model") if isinstance(observed.get("model"), str) else None,
            "usage": {key: (raw or {}).get(key) for key in ("total_tokens", "judge_tokens", "overall_tokens")}}
