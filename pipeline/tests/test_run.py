"""Unit: run_all menghentikan run di tahap gagal dan melewati tahap berikutnya."""

from retail_pipeline import run


def test_run_all_stops_at_first_failed_stage(monkeypatch):
    calls, logs = [], []
    monkeypatch.setattr(run.run_log, "start", lambda rid, task: None)
    monkeypatch.setattr(run.run_log, "finish", lambda rid, task, status, details: logs.append((task, status, details)))

    def ok(d, r):
        calls.append("ok")
        return {"n": 1}

    def boom(d, r):
        calls.append("boom")
        raise run.StageFailed("rekonsiliasi gagal: rows")

    def never(d, r):
        calls.append("never")
        return {}

    monkeypatch.setattr(run, "STAGES", (("a", ok), ("b", boom), ("c", never)))
    assert run.run_all("2011-12-09", "rid") == "FAILED"
    assert calls == ["ok", "boom"]
    assert logs[-1] == ("run_all", "FAILED", {"failed_stage": "b"})
    assert ("b", "FAILED", {"error": "StageFailed: rekonsiliasi gagal: rows"}) in logs
