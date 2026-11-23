CREATE TABLE IF NOT EXISTS ops.pipeline_run_log (
    run_id      text        NOT NULL,
    task        text        NOT NULL,
    status      text        NOT NULL,
    started_at  timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    details     jsonb       NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS ops.dq_results (
    run_id     text    NOT NULL,
    check_name text    NOT NULL,
    status     text    NOT NULL,
    expected   numeric,
    actual     numeric
);

CREATE TABLE IF NOT EXISTS ops.contract_results (
    run_id   text  NOT NULL,
    contract text  NOT NULL,
    version  text  NOT NULL,
    status   text  NOT NULL,
    details  jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS ops.alert_log (
    sent_at timestamptz NOT NULL DEFAULT now(),
    level   text        NOT NULL,
    run_id  text,
    channel text        NOT NULL,
    status  text        NOT NULL
);
