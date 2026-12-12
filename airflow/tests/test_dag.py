"""Tes struktur DAG. Butuh Airflow: jalankan di container (`make airflow-test`)."""

from datetime import timedelta
from pathlib import Path

import pytest

pytest.importorskip("airflow")
from airflow.models import DagBag  # noqa: E402

DAGS = Path(__file__).resolve().parents[1] / "dags"
ORDER = [
    "ingest_bronze",
    "build_silver",
    "validate_silver",
    "publish_silver",
    "load_silver_to_pg",
    "build_gold",
    "score_customers",
    "validate_gold",
    "reconcile",
    "publish_gold",
    "notify_run",
]


@pytest.fixture(scope="module")
def dag():
    bag = DagBag(dag_folder=str(DAGS), include_examples=False)
    assert bag.import_errors == {}
    return bag.get_dag("online_retail")


def test_dag_task_order(dag):
    assert dag.dag_id == "online_retail"
    assert sorted(dag.task_ids) == sorted(ORDER)
    for upstream, downstream in zip(ORDER, ORDER[1:]):
        assert dag.get_task(upstream).downstream_task_ids == {downstream}
    assert dag.get_task(ORDER[0]).upstream_task_ids == set()
    for task in dag.tasks:
        gate = task.task_id in {"validate_silver", "validate_gold", "reconcile"}
        assert task.retries == (0 if gate else 2), task.task_id  # gerbang deterministik tidak di-retry
        assert task.retry_delay == timedelta(minutes=5)
        assert task.execution_timeout == timedelta(minutes=30), task.task_id  # task menggantung dihentikan
        assert task.on_failure_callback


def test_dag_schedule_and_params(dag):
    assert dag.schedule_interval == "@daily"
    assert dag.catchup is False
    assert dag.max_active_runs == 1
    assert dag.dagrun_timeout == timedelta(hours=2)
    assert dag.max_consecutive_failed_dag_runs == 3  # dijeda sendiri sesudah 3 run gagal berturut-turut
    assert dag.params["ingest_date"] == "2011-12-09"


def test_pipeline_run_id_is_stable_per_dag_run():
    import sys

    sys.path.insert(0, str(DAGS))
    from online_retail_dag import pipeline_run_id

    rid = pipeline_run_id("manual__2011-12-09T00:00:00+00:00")
    assert rid == pipeline_run_id("manual__2011-12-09T00:00:00+00:00")
    assert rid.startswith("airflow-") and ":" not in rid and "+" not in rid


def test_heavy_tasks_have_sla_and_dag_has_sla_callback(dag):
    assert dag.sla_miss_callback is not None
    for task in dag.tasks:
        assert task.sla == timedelta(minutes=30)


def test_sla_miss_callback_sends_warn_with_task_names_only(monkeypatch):
    import sys
    from datetime import datetime, timezone
    from types import SimpleNamespace

    sys.path.insert(0, str(DAGS))
    import online_retail_dag as mod

    calls = []
    monkeypatch.setattr(mod.notifier, "send", lambda *a: calls.append(a) or True)
    when = datetime(2011, 12, 9, tzinfo=timezone.utc)
    slas = [SimpleNamespace(task_id="build_gold", execution_date=when), SimpleNamespace(task_id="load_silver_to_pg", execution_date=when)]
    mod.on_sla_miss(dag=None, task_list="build_gold\nload_silver_to_pg", blocking_task_list="", slas=slas, blocking_tis=[])
    ((level, run_id, kind, msg),) = calls
    assert (level, kind) == ("WARN", "sla_miss")
    assert run_id == mod.pipeline_run_id("scheduled__2011-12-09T00:00:00+00:00")
    assert "build_gold" in str(msg) and "load_silver_to_pg" in str(msg) and "SLA" in str(msg)


def test_sla_miss_callback_never_raises(monkeypatch):
    import sys

    sys.path.insert(0, str(DAGS))
    import online_retail_dag as mod

    def boom(*a):
        raise RuntimeError("x")

    monkeypatch.setattr(mod.notifier, "send", boom)
    mod.on_sla_miss(dag=None, task_list="", blocking_task_list="", slas=[object()], blocking_tis=[])
