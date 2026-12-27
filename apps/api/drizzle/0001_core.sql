CREATE TABLE app_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), login text NOT NULL UNIQUE, name text NOT NULL,
  password_hash text, enabled boolean NOT NULL DEFAULT true, demo boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE role (code text PRIMARY KEY, name text NOT NULL);
CREATE TABLE permission (code text PRIMARY KEY);
CREATE TABLE user_role (
  user_id uuid REFERENCES app_user, role_code text REFERENCES role, PRIMARY KEY(user_id,role_code)
);
CREATE TABLE role_permission (
  role_code text REFERENCES role, capability text REFERENCES permission, PRIMARY KEY(role_code,capability)
);
CREATE TABLE login_session (
  digest text PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_user, expires timestamptz NOT NULL
);
CREATE INDEX session_expiry ON login_session(expires);
INSERT INTO role VALUES ('assistant','业助'),('engineer','技术'),('production','生产'),('sales','销售查询'),
 ('service','售后查询'),('manager','管理'),('admin','系统管理员'),('archive','研发部归档授权');
INSERT INTO permission VALUES ('orders'),('tech'),('build'),('trace'),('salesDocs'),('report'),('admin'),('archive'),('unlock');
INSERT INTO role_permission VALUES ('assistant','orders'),('engineer','tech'),('engineer','trace'),
 ('production','build'),('production','trace'),('sales','salesDocs'),('sales','trace'),
 ('service','trace'),('manager','report'),('admin','admin'),('archive','archive'),('archive','unlock');

CREATE TABLE model (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE NOT NULL,
  category text NOT NULL CHECK(category IN ('普通机','过滤泵')), rule integer NOT NULL DEFAULT 1
);
CREATE TABLE sales_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE,
  customer text NOT NULL, ordered date NOT NULL, due date,
  created_by uuid NOT NULL REFERENCES app_user, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sales_order_date ON sales_order(ordered DESC);
CREATE TABLE order_line (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES sales_order,
  model_id uuid NOT NULL REFERENCES model, seq integer NOT NULL CHECK (seq>0),
  kind text NOT NULL CHECK(kind IN ('标准','非标')), requirement text NOT NULL DEFAULT '',
  rule integer NOT NULL, archived_at timestamptz, archived_by uuid REFERENCES app_user,
  version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id,model_id), UNIQUE (order_id,seq), UNIQUE(id,model_id),
  CHECK ((archived_at IS NULL)=(archived_by IS NULL))
);
CREATE INDEX lines_model ON order_line(model_id);
-- 数量由有效设备汇总，减量后保留失效码。
CREATE TABLE actual_configuration (
  line_id uuid PRIMARY KEY REFERENCES order_line, values_json jsonb NOT NULL CHECK(jsonb_typeof(values_json)='object')
);
CREATE TABLE test_batch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), line_id uuid NOT NULL REFERENCES order_line, seq integer NOT NULL,
  result jsonb, revision integer NOT NULL DEFAULT 0, tested_at timestamptz, tested_by uuid REFERENCES app_user,
  UNIQUE(line_id,seq), UNIQUE(line_id,id),
  CHECK ((result IS NULL AND revision=0 AND tested_at IS NULL) OR
         (result IS NOT NULL AND revision>0 AND tested_at IS NOT NULL AND tested_by IS NOT NULL AND
         result ?& ARRAY['current','flow','pressure','passed'] AND jsonb_typeof(result->'passed')='boolean'))
);
CREATE TABLE device (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), line_id uuid NOT NULL REFERENCES order_line,
  batch_id uuid NOT NULL, seq integer NOT NULL CHECK(seq>0), code text UNIQUE NOT NULL,
  voided_at timestamptz, UNIQUE(line_id,seq), UNIQUE(line_id,id),
  FOREIGN KEY(line_id,batch_id) REFERENCES test_batch(line_id,id)
);
CREATE INDEX device_batch ON device(batch_id);
CREATE TABLE label_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, device_id uuid NOT NULL REFERENCES device,
  actor uuid NOT NULL REFERENCES app_user, action text NOT NULL CHECK(action IN ('打印','通过','失败')),
  scanned text NOT NULL DEFAULT '', reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX label_latest ON label_event(device_id,id DESC);
CREATE TABLE warehouse (line_id uuid PRIMARY KEY REFERENCES order_line, weight numeric CHECK(weight>0), medium text NOT NULL, note text NOT NULL);
CREATE TABLE asset (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
  mime text NOT NULL CHECK(mime IN ('application/pdf','image/png','image/jpeg')),
  data bytea NOT NULL CHECK(octet_length(data) BETWEEN 1 AND 8388608),
  owner_id uuid NOT NULL REFERENCES app_user, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE order_evidence(order_id uuid NOT NULL REFERENCES sales_order, asset_id uuid PRIMARY KEY REFERENCES asset);
CREATE TABLE warehouse_photo (
  line_id uuid NOT NULL REFERENCES order_line, asset_id uuid PRIMARY KEY REFERENCES asset, device_id uuid,
  FOREIGN KEY(line_id,device_id) REFERENCES device(line_id,id)
);
CREATE TABLE document (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, purpose text NOT NULL, UNIQUE (name,purpose)
);
CREATE TABLE document_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), doc_id uuid NOT NULL REFERENCES document, edition text NOT NULL,
  visibility text NOT NULL CHECK(visibility IN ('内部','销售可查')), created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES app_user, UNIQUE(doc_id,edition)
);
CREATE TABLE document_file (
  version_id uuid NOT NULL REFERENCES document_version, asset_id uuid UNIQUE NOT NULL REFERENCES asset,
  position integer NOT NULL, PRIMARY KEY(version_id,position)
);
CREATE TABLE model_document (
  model_id uuid REFERENCES model, version_id uuid REFERENCES document_version, PRIMARY KEY(model_id,version_id)
);
CREATE TABLE line_document (
  line_id uuid REFERENCES order_line, purpose text NOT NULL, version_id uuid NOT NULL REFERENCES document_version,
  actor uuid NOT NULL REFERENCES app_user, created_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz,
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);
CREATE UNIQUE INDEX current_doc ON line_document(line_id,purpose) WHERE removed_at IS NULL;
CREATE INDEX doc_history ON line_document(version_id);
CREATE TABLE baseline (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), model_id uuid NOT NULL REFERENCES model,
  name text NOT NULL, UNIQUE(model_id,name), UNIQUE(id,model_id)
);
CREATE TABLE baseline_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), baseline_id uuid NOT NULL, model_id uuid NOT NULL,
  source_line_id uuid NOT NULL, revision integer NOT NULL, specification jsonb NOT NULL,
  actor uuid NOT NULL REFERENCES app_user, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(baseline_id,revision), UNIQUE(id,model_id),
  FOREIGN KEY(baseline_id,model_id) REFERENCES baseline(id,model_id),
  FOREIGN KEY(source_line_id,model_id) REFERENCES order_line(id,model_id)
);
CREATE TABLE baseline_document (
  baseline_id uuid REFERENCES baseline_version, purpose text NOT NULL, version_id uuid NOT NULL REFERENCES document_version,
  PRIMARY KEY(baseline_id,purpose)
);
ALTER TABLE order_line ADD COLUMN source_baseline_version_id uuid,
  ADD FOREIGN KEY(source_baseline_version_id,model_id) REFERENCES baseline_version(id,model_id);
CREATE TABLE activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid NOT NULL REFERENCES app_user,
  line_id uuid REFERENCES order_line, action text NOT NULL, description text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX line_audit ON activity(line_id,id DESC);
