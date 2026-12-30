import pytest

from worker.results import evaluation_report_path, summarize


def row(case_id="a", status="PASS"):
    return {"case_id": case_id, "status": status, "grading": {"status": status,
            "assertion_results": [{"text": "expected text", "passed": status == "PASS"}]}}


def test_completed_assertion_failure_is_not_system_failure():
    result = summarize({"case_results": [row(status="FAIL")]}, ["a"], 1)
    assert (result["execution_state"], result["verdict"]) == ("SUCCEEDED", "FAILED")


@pytest.mark.parametrize("rows", [[], [row("other")], [row(), row()],
                                  [{"case_id": "a", "status": "SKIP"}],
                                  [{"case_id": "a", "status": "ERROR"}],
                                  [{"case_id": "a", "status": "PASS", "grading": {"status": "PASS"}}]])
def test_incomplete_or_invalid_report_never_passes(rows):
    result = summarize({"case_results": rows}, ["a"], 0)
    assert result["verdict"] == "INCOMPLETE"


def test_requested_model_is_not_actual_model():
    result = summarize({"case_results": [row()], "requested_configuration": {"model": "requested"}}, ["a"], 0)
    assert result["verdict"] == "PASSED"
    assert result["actual_model"] is None


@pytest.mark.parametrize("paths,expected", [
    (["iteration-1/result.json", "iteration-1/a/with_skill/outputs/workspace/result.json"],
     "iteration-1/result.json"),
    (["result.json"], "result.json"),
    (["iteration-1/a/with_skill/outputs/workspace/result.json"], None),
    (["result.json", "iteration-1/result.json"], None),
    (["iteration-1/result.json", "iteration-2/result.json"], None),
])
def test_only_one_standard_report_root_is_accepted(paths, expected):
    assert evaluation_report_path(paths) == expected


@pytest.mark.parametrize("assertion", [
    {"text": "not run", "passed": True, "skipped": True},
    {"text": "not run", "passed": False, "skipped": True},
    {"passed": True}, {"passed": True, "text": None}, None,
])
def test_invalid_or_unexecuted_assertion_has_no_verdict(assertion):
    case = row()
    case["grading"]["assertion_results"] = [assertion]
    result = summarize({"case_results": [case]}, ["a"], 0)
    assert result["verdict"] == "INCOMPLETE"
    assert result["cases"][0]["raw"] == case


def test_failed_gate_can_skip_judge():
    case = row(status="FAIL")
    case["grading"]["assertion_results"].append({"text": "judge", "passed": False, "skipped": True})
    result = summarize({"case_results": [case]}, ["a"], 1)
    assert result["verdict"] == "FAILED"
