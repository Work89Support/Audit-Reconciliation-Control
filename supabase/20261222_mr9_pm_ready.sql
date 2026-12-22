-- MR9 may reconcile received PM against BO without waiting for a bank PDF.
-- Missing account evidence stays in summary.waiting_bo; it is not a match,
-- a loss or permission to create/close a case. Existing quality/primary gates
-- and worker leases remain unchanged. Refresh only the intended open job
-- separately after deployment; never requeue historical accepted reports here.
begin;

update public.recon_requirements
set required_groups='[["stm_pdf","pm_statement"],["bo_main","manual_credit","manual_payment"]]'::jsonb,
    note='MR9: มี BO และ STM/PM อย่างน้อยหนึ่งไฟล์ให้กระทบยอดส่วนที่ได้รับได้; บัญชีที่ยังไม่มี STM/PM คงรอหลักฐาน ไม่จับคู่ฝืน ไม่สร้างเคสจากรายการรอ และไม่พักทั้งบริษัท',
    updated_at=now()
where company='MR9';

commit;
