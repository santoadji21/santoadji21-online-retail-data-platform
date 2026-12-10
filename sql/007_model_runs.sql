-- Catatan pelatihan model ML (klaster pelanggan dan churn): metrik agregat saja, tanpa data pelanggan. Idempotent per (run_id, model).
CREATE TABLE IF NOT EXISTS ops.model_runs (
    run_id     text        NOT NULL,
    model      text        NOT NULL CHECK (model IN ('churn', 'cluster')),
    trained_at timestamptz NOT NULL DEFAULT now(),
    algorithm  text        NOT NULL,
    params     jsonb       NOT NULL,
    metrics    jsonb       NOT NULL,
    PRIMARY KEY (run_id, model)
);

-- Keluaran model (ditulis tahap Python `score_customers`, DELETE+INSERT dalam satu transaksi; kontrak: contracts/mart_customer_*.odcs.yaml).
CREATE TABLE IF NOT EXISTS marts.customer_churn_score (
    customer_id       bigint        NOT NULL PRIMARY KEY,
    snapshot_date     date          NOT NULL,
    churn_probability numeric(7, 6) NOT NULL CHECK (churn_probability BETWEEN 0 AND 1),
    risk_band         text          NOT NULL CHECK (risk_band IN ('LOW', 'MEDIUM', 'HIGH')),
    model_run_id      text          NOT NULL
);

CREATE TABLE IF NOT EXISTS marts.customer_cluster_summary (
    model_run_id       text          NOT NULL,
    cluster            integer       NOT NULL,
    label              text          NOT NULL,
    customers          integer       NOT NULL,
    share_pct          numeric(5, 2) NOT NULL,
    avg_recency_days   numeric(8, 1) NOT NULL,
    avg_orders         numeric(8, 2) NOT NULL,
    avg_revenue        numeric(14, 2) NOT NULL,
    revenue_share_pct  numeric(5, 2) NOT NULL,
    PRIMARY KEY (model_run_id, cluster)
);
