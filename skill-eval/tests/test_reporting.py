import json
from uuid import uuid4

import pytest

from backend.quality import compare
from backend.report_analysis import checklist, reconcile
from backend.storage import PackageError, PackageFile
from backend.validation import normalize_suite
from tests.test_queue import claim, complete, ready, task


def test_import_ids_preserve_source_and_survive_reordering():
    def converted(ids):
        data = [{"id": value, "prompt": "test", "expected_output": "ok"} for value in ids]
        files, _ = normalize_suite({"evals.json": PackageFile(json.dumps(data).encode())})
        return json.loads(files["evals/import-ids.json"].data)

    ids = ["a/b", "a?b", "a-b", "中文", "x" * 150, "Upper", "upper"]
    result = converted(ids)
    assert result == converted(reversed(ids))
    assert sorted(result.values()) == sorted(ids)
    assert max(map(len, result)) <= 64
    assert result["case-a-b"] == "a-b"
    with pytest.raises(PackageError):
        converted(["same", "same"])


def test_observations_are_independent_of_the_score():
    cases = [{"id": "a", "checks": {"output": ["content"], "safety": ["no write"]}}]
    summary = {"cases": [{"case_id": "a", "verdict": "PASSED", "raw": {"status": "PASS",
        "grading": {"assertion_results": [{"text": "content", "passed": True}]}}}]}
    checks = checklist(cases, summary)
    assert checks["output"][0]["state"] == "PASSED"
    assert checks["safety"][0]["state"] == "REVIEW"
    assert checks["process"] == []
    events = []
    for name, payload in [
        ("run_started", {"task_total": 1}),
        ("case_started", {"case_id": "a", "task_id": "case-1", "iteration": 1, "configuration": "default"}),
        ("case_completed", {"case_id": "a", "task_id": "case-1", "iteration": 1,
                            "configuration": "default", "status": "PASS"}),
        ("run_finished", {"status": "COMPLETED", "completed_tasks": 1,
                          "passed": 1, "failed": 0, "errored": 0, "skipped": 0}),
    ]:
        events.append(dict(sequence_number=len(events)+1, event=name, payload=payload,
                           event_version=1, protocol_version=1, invocation_id="demo", last_event=name=="run_finished"))
    assert reconcile(events, cases, summary, "COMPLETED") == "verified"
    assert reconcile(events[:-1], cases, summary, "COMPLETED") == "incomplete"
    assert reconcile(events, cases, summary, "CANCELLED") == "cancelled"
    events[2]["payload"]["status"] = "FAIL"
    assert reconcile(events, cases, summary, "COMPLETED") == "conflict"
    assert summary["cases"][0]["verdict"] == "PASSED"


def test_compare_distinguishes_absent_and_changed_evidence():
    config = dict(suite_blob="suite", engine="codex", skill_up_version="0.14.0", cli="0.162.1",
                  model="demo", connection="local", actual="demo", timeout="30")
    assert compare(config, config) == ([], [])
    assert compare(config, dict(config, actual=None)) == ([], ["实际模型"])
    assert compare(config, dict(config, timeout="60")) == (["任务时限"], [])


def test_repeat_and_technical_runs(admin):
    _, auth, uploaded, _ = ready(admin)
    for technical in [False, False, True]:
        created = task(admin, uploaded, technical=technical)
        job = claim(admin, auth)
        assert complete(admin, auth, job).is_success
        url = "/api/tasks/" + created["id"]
        analysis = url + "/attempts/" + job["attempt_id"] + "/analysis"
        assert admin.get(analysis).json()["reconciliation"] == "missing"
        assert admin.get(analysis.replace(job["attempt_id"], str(uuid4()))).status_code == 404
        comparison = admin.get(url + "/compare").json()
        if comparison["options"]:
            assert comparison["qualification"] == ("technical" if technical else "insufficient")
            assert "实际模型" in comparison["missing"]
            assert comparison["rows"][0]["before"] == "PASSED"
    page = admin.get("/api/tasks?paginated=true&compact=true&outcome=VALID").json()
    assert page["stats"]["passed"] == page["total"] == 2
    assert sum(row["total"] for row in page["trend"]) == 2
    assert len(admin.get("/api/tasks?outcome=TECHNICAL").json()) == 1


@pytest.mark.parametrize("kind", ["skills", "sets"])
def test_availability_preview_and_frozen_tasks(admin, kind):
    _, auth, uploaded, saved = ready(admin)
    id_ = uploaded["skill"]["id"] if kind == "skills" else saved["set_id"]
    url = f"/api/availability/{kind}/{id_}"
    first = admin.get(url).json()
    created = task(admin, uploaded)
    stale = admin.post(url, json={"disabled": True, "preview": first["preview"]})
    assert stale.status_code == 409
    current = admin.get(url).json()
    assert current["queued"] == current["cases"] == 1
    for _ in range(2):
        assert admin.post(url, json={"disabled": True, "preview": current["preview"]}).is_success
    assert admin.get(f"/api/directory?view={kind}&status=disabled").json()["total"] == 1
    assert admin.post(f"/api/sets/{saved['set_id']}/drafts", json={}).status_code == 409
    request = {"kind": "evaluate", "skill_version_id": uploaded["version"]["id"], "set_id": saved["set_id"]}
    assert admin.post("/api/tasks", json=request, headers={"Idempotency-Key": str(uuid4())}).status_code in (404, 409)
    job = claim(admin, auth)
    assert job["task_id"] == created["id"]
    assert complete(admin, auth, job).is_success
    assert admin.get("/api/tasks/" + created["id"]).json()["verdict"] == "PASSED"
    preview = admin.get(url).json()["preview"]
    assert admin.post(url, json={"disabled": False, "preview": preview}).is_success
    pending = task(admin, uploaded)
    assert admin.post("/api/tasks/" + pending["id"] + "/cancel").is_success
    assert admin.post(url, json={"disabled": True, "preview": admin.get(url).json()["preview"]}).is_success
    retry = admin.post("/api/tasks/" + pending["id"] + "/retry", headers={"Idempotency-Key": str(uuid4())})
    assert retry.status_code in (404, 409)


def test_latest_assessment_and_distinct_coverage(admin):
    _, auth, uploaded, _ = ready(admin)
    assert admin.get("/api/directory?status=untested").json()["total"] == 1
    for _ in range(2):
        latest = task(admin, uploaded)
        assert complete(admin, auth, claim(admin, auth)).is_success
    task(admin, uploaded, technical=True)
    assert complete(admin, auth, claim(admin, auth)).is_success
    page = admin.get("/api/tasks?paginated=true&compact=true&outcome=COVERED").json()
    assert page["total"] == page["stats"]["skills"] == 1
    assert page["items"][0]["id"] == latest["id"]
    assert page["stats"]["passed"] == 2
    assert admin.get("/api/directory?status=untested").json()["total"] == 0
    assert admin.get("/api/directory?status=failed").json()["total"] == 0
    entry = admin.get("/api/directory").json()["items"][0]["skill"]
    assert entry["recent"]["id"] == latest["id"]
    assert entry["evaluated"] is True


def test_rename_preserves_task_snapshot_and_rejects_stale_name(admin):
    _, _, uploaded, saved = ready(admin)
    original = task(admin, uploaded)
    url = "/api/sets/" + saved["set_id"]
    previous = admin.get(url).json()["name"]
    change = {"previous": previous, "name": "新版案例"}
    assert admin.patch(url, json=change).is_success
    assert admin.patch(url, json=change).is_success
    assert admin.patch(url, json=dict(change, name="其他")).status_code == 409
    assert admin.patch(url, json=dict(change, name="  ")).status_code == 422
    assert admin.get("/api/tasks/" + original["id"]).json()["input"]["set_name"] == previous
    assert task(admin, uploaded)["input"]["set_name"] == "新版案例"
    row = admin.get("/api/directory?view=sets&query=新版案例").json()["items"][0]["suite"]
    assert row["case_count"] == 1 and row["active_version_id"] == saved["id"]
