-- 不将既有的单机专属照片自动改为整行共享。
LOCK TABLE warehouse_photo IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM warehouse_photo WHERE device_id IS NOT NULL) THEN
    RAISE EXCEPTION '存在单机入库照片，请先备份并核实照片归属，再迁移到订单行共用模式';
  END IF;
END $$;

ALTER TABLE warehouse_photo
  DROP COLUMN device_id,
  DROP CONSTRAINT warehouse_photo_line_id_fkey,
  ADD CONSTRAINT warehouse_photo_receipt_fk FOREIGN KEY (line_id) REFERENCES warehouse(line_id);
