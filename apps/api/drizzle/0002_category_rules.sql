-- 属性名是稳定业务键，已发布的定义、规则及其排序只追加，不就地覆盖。
CREATE TABLE product_category (
  name text PRIMARY KEY, current_rule integer NOT NULL CHECK(current_rule > 0),
  position integer GENERATED ALWAYS AS IDENTITY
);
CREATE TABLE category_rule (
  category text NOT NULL REFERENCES product_category, revision integer NOT NULL CHECK(revision > 0),
  documents jsonb NOT NULL, warehouse_fields jsonb NOT NULL,
  actor uuid REFERENCES app_user, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(category,revision)
);
ALTER TABLE product_category ADD FOREIGN KEY(name,current_rule)
  REFERENCES category_rule(category,revision) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE attribute_definition (
  name text PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('文本','数值','单选')),
  unit text NOT NULL DEFAULT '', options jsonb NOT NULL DEFAULT '[]'
);
CREATE TABLE category_attribute (
  category text NOT NULL, revision integer NOT NULL,
  stage text NOT NULL CHECK(stage IN ('制造','测试','入库')), position integer NOT NULL,
  name text NOT NULL REFERENCES attribute_definition, required boolean NOT NULL,
  prefill boolean NOT NULL, shared boolean NOT NULL, part text NOT NULL,
  PRIMARY KEY(category,revision,stage,name), UNIQUE(category,revision,position),
  FOREIGN KEY(category,revision) REFERENCES category_rule,
  CHECK(stage='制造' OR (NOT prefill AND NOT shared)), CHECK(shared OR part='')
);

INSERT INTO product_category(name,current_rule) VALUES ('过滤机',1),('智能过滤机',1),('泵浦',1);
INSERT INTO category_rule(category,revision,documents,warehouse_fields)
 SELECT name,1,case when name='泵浦' then '["说明书","尺寸图","曲线图"]'::jsonb
   else '["说明书","尺寸图","加工图"]'::jsonb end,
   case when name='泵浦' then '["裸机净重","产品视图"]'::jsonb
   else '["裸机净重","滤材规格与数量","产品视图"]'::jsonb end
 FROM product_category;

-- 原始记录的值可能已带单位，按原文保留。
INSERT INTO attribute_definition(name,kind)
 SELECT unnest(array['滤桶材质','泵浦系列','电机品牌','泵浦马力','入口口径','最高耐温','外形尺寸',
  '电机功率','泵浦材质','阀门品牌','阀门规格','轴封品牌','轴封规格','出口口径','入口高度','出口高度','备注']), '文本';
INSERT INTO category_attribute
 SELECT c.name,1,'制造',f.ord,f.label,f.ord<=7,f.label<>'备注',f.label<>'备注',
  case when f.label LIKE '电机%' then '电机' when f.label LIKE '轴封%' then '轴封'
   when f.label LIKE '阀门%' then '阀门' when f.label LIKE '泵浦%' then '泵浦'
   when f.label='滤桶材质' then '滤桶材质' else '' end
 FROM product_category c CROSS JOIN LATERAL unnest(
    case when c.name='泵浦' then array['泵浦系列','泵浦材质','电机品牌','泵浦马力','入口口径','出口口径','外形尺寸',
      '电机功率','轴封品牌','轴封规格','最高耐温','备注']
    else array['滤桶材质','泵浦系列','电机品牌','泵浦马力','入口口径','最高耐温','外形尺寸',
      '电机功率','泵浦材质','阀门品牌','阀门规格','轴封品牌','轴封规格','出口口径','入口高度','出口高度','备注']
    end) WITH ORDINALITY AS f(label,ord);

ALTER TABLE model DROP CONSTRAINT model_category_check;
UPDATE model SET category=case category when '普通机' then '过滤机' when '过滤泵' then '泵浦' end;
ALTER TABLE model ADD UNIQUE(id,category), ADD FOREIGN KEY(category,rule) REFERENCES category_rule;
ALTER TABLE order_line ADD COLUMN category text;
UPDATE order_line l SET category=m.category FROM model m WHERE m.id=l.model_id;
ALTER TABLE order_line ALTER COLUMN category SET NOT NULL,
  ADD FOREIGN KEY(model_id,category) REFERENCES model(id,category),
  ADD FOREIGN KEY(category,rule) REFERENCES category_rule;
ALTER TABLE warehouse ADD COLUMN extras jsonb NOT NULL DEFAULT '{}';
