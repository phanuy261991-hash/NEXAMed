import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import type { ModulePackId } from '@nexamed/shared';

export const SYSTEM_TEST_ACTOR = '00000000-0000-0000-0000-000000000000';

/** Chi nhánh mặc định của tenant (docs/DECISIONS.md #231) — dùng khi spec tạo trực tiếp lượt khám/lịch hẹn/phòng... qua Prisma đặc quyền. Cần đã gọi `seedDefaultRolesForTenant`. */
export async function getDefaultBranchId(prisma: PrismaClient, tenantId: string): Promise<string> {
  const branch = await prisma.branch.findFirstOrThrow({ where: { tenantId, isDefault: true, deletedAt: null }, select: { id: true } });
  return branch.id;
}

export interface TenantFixtureRef {
  id: string;
}

export interface TwoTenantFixture {
  tenantA: TenantFixtureRef;
  tenantB: TenantFixtureRef;
  /** Đưa thêm một công ty do chính test tạo (ví dụ qua khu quản trị nền tảng) vào phạm vi `cleanup()`. */
  trackTenant(id: string): void;
  cleanup(): Promise<void>;
}

/**
 * Helper dùng chung cho test cách ly tenant (S1-07) — tạo 2 tenant qua Prisma client đặc quyền
 * (thường là `new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } })`,
 * bỏ qua RLS) và trả về hàm `cleanup()` xoá đúng phạm vi đã tạo theo đúng thứ tự FK. Thay cho
 * việc mỗi spec tự lặp lại boilerplate tạo/xoá tenant — đã thấy lặp lại ở `tenant-isolation.spec.ts`,
 * `rbac.spec.ts`, `auth.spec.ts`, `break-glass.spec.ts` (xem .claude/docs/coding-standards.md
 * mục Chống trùng lặp). Không retrofit 4 spec đó (đã pass, đã hiểu rõ pattern cũ) — dùng cho
 * test HTTP e2e và module nghiệp vụ mới từ S2 trở đi; xem cách dùng trong
 * `src/modules/iam/auth-login-http.spec.ts`.
 * `modulePacks`: gói chức năng bật sẵn cho cả hai công ty (#378); truyền `[]` khi spec thử chính trạng thái chưa bật.
 */
export async function createTwoTenantFixture(prisma: PrismaClient, namePrefix = 'Test', modulePacks: readonly ModulePackId[] = ['lab', 'imaging']): Promise<TwoTenantFixture> {
  const tenantA = await prisma.tenant.create({
    data: { name: `${namePrefix} A ${randomUUID()}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
  });
  const tenantB = await prisma.tenant.create({
    data: { name: `${namePrefix} B ${randomUUID()}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
  });
  const tenantIds = [tenantA.id, tenantB.id];
  // Đường dùng: ký đơn bắt buộc có (Thông tư 26/2025). `TEST_ROUTE` là mã các spec khai ở danh mục thuốc.
  await prisma.referenceCatalog.createMany({
    data: tenantIds.flatMap((tenantId) =>
      [{ code: 'U01', name: 'Uống' }, { code: 'TEST_ROUTE', name: 'Uống' }].map((r) => ({ tenantId, category: 'DRUG_ROUTE', ...r, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR })),
    ),
  });

  await prisma.tenantModule.createMany({
    data: tenantIds.flatMap((tenantId) => modulePacks.map((moduleCode) => ({ tenantId, moduleCode, isEnabled: true, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR }))),
  });

  return {
    tenantA: { id: tenantA.id },
    tenantB: { id: tenantB.id },
    trackTenant(id: string) {
      tenantIds.push(id);
    },
    async cleanup() {
      await prisma.restrictedIcd10Code.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Thứ tự xoá theo FK: bảng con trước bảng cha. deleteMany trên bảng không có dòng nào
      // khớp là no-op an toàn — không cần biết trước caller có seed role/session hay không.
      await prisma.auditLog.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // idempotency_key (#257) tham chiếu tenant + user_account (FK RESTRICT), không bảng nào tham chiếu nó — mọi POST có header `Idempotency-Key` đều để lại dòng.
      await prisma.idempotencyKey.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // import_alias (#306 GĐ3) — chỉ tham chiếu tenant, không bảng nào tham chiếu nó.
      await prisma.importAlias.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // exam_type_price (docs/DECISIONS.md #079) — không bảng nào khác tham chiếu tới, xoá sớm an toàn.
      await prisma.examTypePrice.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // break_glass_session (S1-04c) tham chiếu tenant (FK RESTRICT) — trước đây chưa spec nào
      // trong fixture dùng chung này thật sự tạo phiên break-glass qua HTTP nên lỗ hổng chưa lộ ra;
      // phát hiện thật khi thêm test break-glass cho "sửa hồ sơ khám sau khi Hoàn tất" (encounter).
      await prisma.breakGlassSession.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // vital_sign/diagnosis/clinical_note tham chiếu encounter; encounter tham chiếu
      // patient/user_account/appointment (FK RESTRICT, Sprint 3) — phải xoá cả ba trước
      // appointment/patient/user_account. diagnosis còn tham chiếu icd10_catalog (FK RESTRICT,
      // S3-05→07) nhưng icd10_catalog không thuộc phạm vi tenant nên không cần xoá ở đây.
      await prisma.vitalSign.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // icd10_phrase_usage ("Gợi ý mã ICD-10") chỉ tham chiếu tenant + icd10_catalog — xoá tự do.
      await prisma.icd10PhraseUsage.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // wallet_transaction (Ví tạm ứng) tham chiếu CẢ invoice LẪN cash_voucher (FK RESTRICT, cả hai
      // nullable) — phải xoá TRƯỚC CẢ HAI, tức trước khối payment/invoice và cash_voucher ngay dưới đây.
      await prisma.walletTransaction.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // payment/invoice_line/invoice (Thu ngân cơ bản, Sprint 5/6) — payment tham chiếu invoice,
      // invoice_line tham chiếu CẢ invoice LẪN encounter_service_item (FK RESTRICT) nên phải xoá cả
      // 3 bảng này TRƯỚC encounter_service_item/encounter ngay dưới đây.
      // #203 — payment.refund_id → invoice_refund; invoice_refund_line → invoice_line (+ stock_receipt):
      // xoá payment → invoice_refund_line → invoice_refund → invoice_line. Dòng hoàn tham chiếu
      // stock_receipt nên xoá TRƯỚC nhóm stock_receipt ở dưới (đã nằm sau khối này).
      await prisma.payment.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.invoiceRefundLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.invoiceRefund.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.invoiceLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.invoice.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // "Công nợ nhà cung cấp" (docs/DECISIONS.md #180/#182) — `supplier_debt_entry` tham chiếu CẢ
      // `stock_receipt` LẪN `stock_issue` (Phần C, #180/#182) LẪN `cash_voucher` (FK RESTRICT), phải
      // xoá TRƯỚC CẢ BA — di chuyển LÊN ĐÂY (đảo vị trí so với bản Phần A cũ, lúc đó `stock_issue_id`
      // chưa tồn tại nên xoá sau `stockIssue.deleteMany()` vẫn an toàn) để đứng TRƯỚC khối
      // `stockIssueLine`/`stockIssue` ngay dưới đây. Tự tham chiếu (`reversal_of_id`, đúng lý do C8/
      // `prescription.supersedesId`) — Phần A/B/C CHƯA có đường ghi REVERSAL nào cho RETURN nên trong
      // thực tế vòng lặp chỉ chạy 1 lần, nhưng viết đúng "xoá theo tầng" ngay từ đầu để không vỡ khi
      // Phần D (Huỷ chứng từ) thêm đường ghi REVERSAL thật.
      for (let i = 0; i < 20; i++) {
        const referenced = await prisma.supplierDebtEntry.findMany({
          where: { tenantId: { in: tenantIds }, reversalOfId: { not: null } },
          select: { reversalOfId: true },
        });
        const referencedIds = [...new Set(referenced.map((r) => r.reversalOfId).filter((v): v is string => v !== null))];
        const deleted = await prisma.supplierDebtEntry.deleteMany({ where: { tenantId: { in: tenantIds }, id: { notIn: referencedIds } } });
        if (deleted.count === 0) break;
      }
      await prisma.supplierDebtAccount.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // "Công nợ nhà cung cấp" Phần D (docs/DECISIONS.md #180/#182) — `supplier_debt_adjustment`
      // tham chiếu CẢ `stock_receipt` LẪN `stock_issue` LẪN `cash_voucher` (target_*_id, FK RESTRICT)
      // nên phải xoá TRƯỚC CẢ BA, đúng lý do `supplierDebtEntry` ở trên. Ngược lại, `supplier_debt_
      // entry.adjustment_id` trỏ TỚI adjustment (không phải chiều ngược) nên đã an toàn xoá entry
      // trước ở trên rồi mới xoá adjustment ở đây (không cần vòng lặp — adjustment không tự tham chiếu).
      await prisma.supplierDebtAdjustment.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Kho Thuốc GĐ2+GĐ3 (#146/#163) — di chuyển SỚM LÊN ĐÂY (đảo vị trí so với bản GĐ2 cũ, lúc
      // đó chưa có phụ thuộc chéo nào với lâm sàng nên đặt sau encounter cho gọn): `stock_issue`
      // tham chiếu `prescription` (FK RESTRICT) nên phải xoá TRƯỚC khối prescription/encounter bên
      // dưới; `stock_issue_line` tham chiếu `prescription_item`/`drug`/`inventory_batch`/
      // `stock_issue` nên phải xoá SỚM NHẤT trong khối này (trước cả `prescriptionItem` bên dưới,
      // và trước `stock_issue`/`inventory_batch` chính nó); `stock_ledger` nay CŨNG tham chiếu
      // `stock_issue` (`source_issue_id`) nên phải xoá TRƯỚC `stock_issue`. `invoice_line` đã xoá
      // ở dòng ngay trên (tham chiếu `stock_issue_line`) nên an toàn xoá `stock_issue_line` ở đây.
      // "Phiếu xuất gốc" TUỲ CHỌN cho RETURN_FROM_USE (docs/DECISIONS.md #195) — `stock_receipt.
      // source_issue_id` trỏ TỚI `stock_issue` (FK RESTRICT), ngược chiều với `stock_issue.
      // source_receipt_id` trỏ TỚI `stock_receipt` đã xử lý bằng thứ tự xoá (issue trước, receipt
      // sau) — tạo vòng phụ thuộc CHÉO thật giữa 2 bảng, không thể xoá theo đúng thứ tự cho CẢ HAI
      // chiều cùng lúc. Phá vòng bằng UPDATE gỡ liên kết này TRƯỚC khi xoá (không ảnh hưởng dữ liệu
      // nghiệp vụ thật — chỉ chạy trong cleanup test), đúng tinh thần vòng lặp gỡ `reversalOfId` ở
      // `supplierDebtEntry` phía trên, nhưng đơn giản hơn (1 lượt UPDATE đủ, không tự tham chiếu lặp).
      await prisma.stockReceipt.updateMany({ where: { tenantId: { in: tenantIds } }, data: { sourceIssueId: null } });
      // Đơn “N”, “H” (Thông tư 26/2025, Đợt 3): trỏ tới dòng phiếu xuất, đơn thuốc, tài liệu, tài khoản, chi nhánh nên xoá trước tất cả.
      await prisma.controlledDrugReturnLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.controlledDrugReturn.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.narcoticCommitment.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.narcoticPrescriber.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockIssueLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockBalance.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockLedger.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Sổ tiêm (#341 lát 4b) trỏ tới phiếu xuất / lô / kho / dòng chỉ định tiêm (FK RESTRICT) → xoá trước.
      // Lát 4c: kết quả theo dõi trỏ dòng sổ; cả hai tự tham chiếu `supersedes_id` (RESTRICT, kiểm ngay từng dòng) → gỡ liên kết đính chính trước khi xoá.
      // Hàng gửi tiêm chủng quốc gia (#353) tham chiếu mũi tiêm; hồ sơ tiêm chủng tham chiếu bệnh nhân; tài khoản tham chiếu chi nhánh.
      await prisma.vaccinationSubmission.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.patientImmunizationProfile.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinationInteropCredential.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinationObservation.updateMany({ where: { tenantId: { in: tenantIds } }, data: { supersedesId: null, amendmentReason: null } });
      await prisma.vaccinationObservation.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinationRecord.updateMany({ where: { tenantId: { in: tenantIds } }, data: { supersedesId: null, amendmentReason: null } });
      await prisma.vaccinationRecord.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockIssue.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Kho Thuốc GĐ4, phần "Kiểm kê" (#170) — `stock_count_line.batch_id` tham chiếu
      // `inventory_batch` (FK RESTRICT) nên phải xoá TRƯỚC dòng `inventoryBatch` ngay dưới đây.
      // Kho Thuốc GĐ4, phần "Điều chuyển kho" (#170) — `stock_transfer_line.batch_id` CŨNG tham
      // chiếu `inventory_batch` (FK RESTRICT), cùng lý do phải xoá TRƯỚC `inventoryBatch`.
      await prisma.stockCountLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockTransferLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.inventoryBatch.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockReceiptLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockReceipt.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // `stock_receipt`/`stock_issue` ở trên có thể trỏ NGƯỢC về `stock_count` (`count_id`)/
      // `stock_transfer` (`transfer_id`, tự sinh lúc Duyệt/Xác nhận nhận hàng) nên CẢ HAI bảng header
      // này phải xoá SAU `stock_receipt`/`stock_issue` — cả hai đã xoá xong ở trên.
      await prisma.stockCount.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockTransfer.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Yêu cầu cấp hàng (#298): `stock_transfer.request_id`/`stock_transfer_line.request_line_id` trỏ về đây nên xoá SAU phiếu điều chuyển; phiếu con trỏ phiếu gốc
      // (`parent_request_id`, FK RESTRICT) và dòng chờ trỏ phiếu con (`wait_child_request_id`) nên gỡ liên kết trước khi xoá.
      // Đơn đặt hàng NCC (#298 giai đoạn 2): dòng yêu cầu chờ đơn (wait_purchase_order_id) và phiếu nhập liên kết (purchase_order_id) trỏ về đơn → gỡ liên kết, xoá dòng/đơn.
      await prisma.stockRequestLine.updateMany({ where: { tenantId: { in: tenantIds } }, data: { waitPurchaseOrderId: null } });
      await prisma.stockReceiptLine.updateMany({ where: { tenantId: { in: tenantIds } }, data: { purchaseOrderLineId: null } });
      await prisma.stockReceipt.updateMany({ where: { tenantId: { in: tenantIds } }, data: { purchaseOrderId: null } });
      await prisma.purchaseOrderLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.purchaseOrder.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockRequestEvent.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockRequestLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.stockRequest.updateMany({ where: { tenantId: { in: tenantIds } }, data: { parentRequestId: null } });
      await prisma.stockRequest.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // cash_voucher/cash_account ("Thu chi tại quầy", Sổ quỹ & Thu chi GĐ1) — cash_voucher tham
      // chiếu CẢ cash_account LẪN cashier_shift (FK RESTRICT), phải xoá TRƯỚC CẢ HAI. payment cũng
      // tham chiếu cash_account (đã xoá ở trên rồi).
      await prisma.cashVoucher.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // cashier_shift ("Chốt ca", 2026-09-03) tham chiếu user_account qua cashier_id (FK RESTRICT,
      // userAccount xoá ở dòng xa hơn dưới nên an toàn) VÀ, từ "Thủ quỹ riêng" (Sổ quỹ & Thu chi
      // GĐ2), tham chiếu cash_account qua drawer_account_id (FK RESTRICT) — phải xoá TRƯỚC
      // cash_account ngay dưới đây (đảo thứ tự so với bản GĐ1 cũ, lúc đó chưa có cột này nên xoá ở
      // đâu cũng an toàn).
      await prisma.cashierShift.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.cashAccount.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // patient_wallet (Ví tạm ứng) tham chiếu patient (FK RESTRICT) — xoá trước patient (dòng dưới).
      // wallet_transaction đã xoá ở trên nên an toàn xoá patient_wallet ở đây.
      await prisma.patientWallet.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // encounter_service_item (docs/DECISIONS.md #080) — cùng lý do vital_sign, sub-resource của
      // encounter, không có self-reference nên xoá thẳng, không cần vòng lặp theo tầng.
      // Lượt gói thai sản (#369) trỏ dịch vụ khám, dòng chỉ định, lượt khám và dòng gói — xoá trước tất cả.
      await prisma.maternityPackUsage.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.encounterServiceItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Cận lâm sàng GĐ3 (#212) — dòng/gói/phiếu chỉ định tham chiếu encounter, technical_service, service_package (FK RESTRICT) nên xoá trước cả ba;
      // invoice_line (đã xoá ở trên) tham chiếu dòng/gói chỉ định. Dòng con trước gói, gói trước phiếu.
      // Cận lâm sàng GĐ4 — kết quả (và giá trị chỉ số) tham chiếu dòng chỉ định + chỉ số xét nghiệm (FK RESTRICT): xoá giá trị trước kết quả, kết quả trước dòng chỉ định.
      await prisma.paraclinicalResultImage.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.paraclinicalResultValue.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // "Gửi mẫu đối tác" (#291): dòng gửi trỏ dòng chỉ định/ống mẫu, đợt gửi trỏ nhà cung cấp + chi nhánh — xoá trước.
      await prisma.labPartnerDispatchItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.labPartnerDispatch.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.labPartnerResultFile.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.paraclinicalResult.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Phụ khoa (#368) trỏ tới dòng chỉ định, lượt khám, thuốc, người bệnh; phiếu đính chính trỏ bản cũ nên xoá dần từ bản mới.
      await prisma.gynecologicalContact.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.cervicalScreening.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.contraceptiveUse.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.contraceptiveType.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.procedureObservation.deleteMany({ where: { tenantId: { in: tenantIds } } });
      for (let i = 0; i < 20; i++) {
        const referenced = await prisma.procedureRecord.findMany({ where: { tenantId: { in: tenantIds }, supersedesId: { not: null } }, select: { supersedesId: true } });
        const deleted = await prisma.procedureRecord.deleteMany({ where: { tenantId: { in: tenantIds }, id: { notIn: referenced.map((r) => r.supersedesId!) } } });
        if (deleted.count === 0) break;
      }
      await prisma.clinicalOrderItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Ống mẫu xét nghiệm (#220): trỏ vào phiếu chỉ định, và tự tham chiếu `replaces_tube_id` (RESTRICT tức thì) → gỡ liên kết thay thế trước khi xoá.
      await prisma.specimenTube.updateMany({ where: { tenantId: { in: tenantIds } }, data: { replacesTubeId: null } });
      await prisma.specimenTube.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.clinicalOrderPackage.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.clinicalOrder.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.diagnosis.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.clinicalNote.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Nhật ký nhắc hẹn tái khám (#285) tham chiếu encounter (FK RESTRICT) — xoá trước.
      await prisma.followUpReminder.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.encounterTreatmentPlan.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Phiếu khám phụ khoa (#360) tham chiếu encounter (FK RESTRICT) — xoá trước.
      await prisma.encounterGynecologicalExam.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.encounterPostpartumScreening.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.encounterPostpartumExam.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.encounterAntenatalExam.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // prescription_item (Sprint 4) tham chiếu prescription + drug (FK RESTRICT) — xoá trước cả
      // hai. prescription tự tham chiếu (supersedes_id, đính chính) — KHÔNG null-hoá-rồi-xoá được
      // như patient.merged_into_id: trigger C8 chặn cả việc sửa supersedes_id trên bản ĐÃ KÝ (đúng
      // thiết kế — không cho sửa nội dung đã ký kể cả để dọn dẹp). Xoá theo tầng thay vào đó: mỗi
      // vòng xoá các dòng KHÔNG bị dòng nào khác còn lại trỏ tới (không phải "bản gốc" của ai), lặp
      // tới khi hết — đủ dùng cho chuỗi đính chính bất kỳ độ sâu, mỗi vòng là 1 câu lệnh riêng nên
      // không phụ thuộc thứ tự xử lý trong 1 statement như xoá gộp cha-con cùng lúc.
      // Liên thông đơn thuốc GĐ3 (#242): hàng chờ gửi tham chiếu prescription_document/encounter/user (FK RESTRICT) và ô bổ sung 8b tham chiếu encounter — xoá TRƯỚC.
      await prisma.prescriptionSubmission.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.encounterInteropKindInfo.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.prescriptionItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // prescription_document (mã đơn thuốc chuẩn Bộ Y tế, #242 GĐ2) tham chiếu prescription (FK RESTRICT); prescription_item.document_id trỏ vào nó nên dòng thuốc đã xoá ở trên.
      await prisma.prescriptionDocument.deleteMany({ where: { tenantId: { in: tenantIds } } });
      for (let i = 0; i < 20; i++) {
        const referenced = await prisma.prescription.findMany({
          where: { tenantId: { in: tenantIds }, supersedesId: { not: null } },
          select: { supersedesId: true },
        });
        const referencedIds = [...new Set(referenced.map((r) => r.supersedesId).filter((v): v is string => v !== null))];
        const deleted = await prisma.prescription.deleteMany({ where: { tenantId: { in: tenantIds }, id: { notIn: referencedIds } } });
        if (deleted.count === 0) break;
      }
      // patient_document (#299) tham chiếu encounter/patient/folder (FK RESTRICT) — xoá tệp rồi thư mục trước encounter và patient.
      await prisma.patientDocument.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.patientDocumentFolder.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Chỉ định tiêm (#341 lát 4a) tham chiếu encounter + mũi gói + drug — xoá mũi rồi phiếu trước encounter (dòng hoá đơn trỏ tới đã xoá ở trên).
      await prisma.vaccinationOrderItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinationOrder.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Phiên trực bàn tiêm (#341 lát 4b): dòng chỉ định trỏ tới (claimed_session_id), trỏ tới phòng/bàn → sau dòng chỉ định, trước phòng/bàn.
      await prisma.vaccinationStationSession.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Câu trả lời mang thai / cho con bú (#364): trỏ tới lượt khám.
      await prisma.encounterPregnancyStatus.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Hồ sơ phá thai (#367) trỏ tới lượt khám, hồ sơ dài hạn, người bệnh; bản đính chính trỏ bản cũ nên xoá dần từ bản mới.
      await prisma.abortionRecordContact.deleteMany({ where: { tenantId: { in: tenantIds } } });
      for (let i = 0; i < 20; i++) {
        const referenced = await prisma.abortionRecord.findMany({ where: { tenantId: { in: tenantIds }, supersedesId: { not: null } }, select: { supersedesId: true } });
        const deleted = await prisma.abortionRecord.deleteMany({ where: { tenantId: { in: tenantIds }, id: { notIn: referenced.map((r) => r.supersedesId!) } } });
        if (deleted.count === 0) break;
      }
      await prisma.encounter.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // care_episode (#359): encounter trỏ tới, tham chiếu patient và user_account — xoá sau encounter, trước cả hai.
      // Lần chốt ngày dự sinh, bé và lần mang thai tự ghi (#361) trỏ tới care_episode — xoá trước.
      await prisma.careEpisodeDating.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.careEpisodeContact.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.careEpisodeMilestone.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.careEpisodeInfant.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.patientPregnancy.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Gói thai sản (#369) trỏ hồ sơ thai kỳ, người bệnh, gói mẫu, dịch vụ (dòng hoá đơn trỏ tới đã xoá ở trên).
      await prisma.maternityPackChange.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.maternityPackItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.maternityPack.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.maternityPackTemplateItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.maternityPackTemplate.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.careEpisode.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // appointment tham chiếu patient/user_account (FK RESTRICT, S2-05) — phải xoá trước cả hai.
      // Mũi gói tiêm trỏ lịch hẹn tự đặt (#341 lát lịch hẹn) — gỡ liên kết trước khi xoá lịch.
      await prisma.vaccinePackItem.updateMany({ where: { tenantId: { in: tenantIds }, appointmentId: { not: null } }, data: { appointmentId: null } });
      await prisma.appointment.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // tenant_module (#341) chỉ tham chiếu tenant — xoá tự do.
      await prisma.tenantModule.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Gói tiêm đã bán (#341 lát 3b) tham chiếu patient, branch, gói mẫu, vắc-xin, drug (FK RESTRICT) — xoá mũi rồi gói trước tất cả.
      // Lần đổi sản phẩm (mục 5c) tham chiếu mũi + gói + drug — xoá trước (dòng hoá đơn trỏ tới đã xoá ở trên).
      await prisma.vaccinePackChange.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinePackItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinePack.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // patient_obgyn_history (#360) tham chiếu patient (FK RESTRICT) — xoá trước patient; patient_pregnancy đã xoá cùng hồ sơ thai kỳ ở trên.
      await prisma.patientObgynHistory.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // patient_birth_history (gói Nhi N1, #330) tham chiếu patient (FK RESTRICT) — xoá trước patient.
      await prisma.patientBirthHistory.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // patient_external_medication (#338) tham chiếu patient và drug (FK RESTRICT) — xoá trước cả hai.
      await prisma.patientExternalMedication.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // insurance_card (S2-04, #243) tham chiếu patient (FK RESTRICT) — xoá trước patient.
      await prisma.insuranceCard.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // patient_allergen (Sprint 4, chốt 2026-08-25) tham chiếu patient (FK RESTRICT) — xoá trước patient.
      await prisma.patientAllergen.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // patient_condition/patient_family_history (Sprint 5) — cùng lý do, tham chiếu patient (FK RESTRICT).
      await prisma.patientCondition.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.patientFamilyHistory.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // patient tự tham chiếu (merged_into_id) — bỏ tham chiếu trước khi xoá để không đụng FK
      // dù test S2-01 hiện chưa seed dữ liệu gộp hồ sơ (PAT-04 chưa hiện thực).
      await prisma.patient.updateMany({ where: { tenantId: { in: tenantIds } }, data: { mergedIntoId: null } });
      await prisma.patient.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Cận lâm sàng GĐ2 (#212) — dòng bảng giá/dịch vụ con của gói tham chiếu drug, technical_service, service_package
      // (FK RESTRICT) nên xoá trước cả ba; bảng cha (price_list/service_package) xoá sau dòng của nó.
      await prisma.priceListItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.priceList.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.servicePackageItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.servicePackage.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // drug_unit/drug_ingredient (Kho Thuốc & Vật tư y tế GĐ1, #146) tham chiếu drug (FK RESTRICT)
      // — xoá trước drug.
      await prisma.drugUnit.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // drug_dose_preset ("Liều mẫu", #267) cũng tham chiếu drug (FK RESTRICT).
      await prisma.drugDosePreset.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.drugDoseRule.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.drugIngredient.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Kho Thuốc GĐ5 — prescription_template_item tham chiếu drug (FK RESTRICT), phải xoá trước
      // cả drug lẫn prescription_template (bảng cha của chính nó).
      // print_template (#211) chỉ tham chiếu tenant — xoá tự do.
      await prisma.printTemplate.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Cận lâm sàng GĐ1 (#212) — bảng con trước bảng cha; technical_service tham chiếu department (FK RESTRICT)
      // nên phải xoá trước department ở dưới.
      await prisma.resultTemplate.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.technicalServiceIndicator.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.labPartnerServicePrice.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Định mức tiêu hao theo dịch vụ (#297 GĐ4) trỏ tới dịch vụ kỹ thuật + thuốc/vật tư — xoá TRƯỚC cả hai.
      await prisma.serviceConsumptionNorm.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.technicalServicePrice.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.labIndicatorReference.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.labIndicator.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.technicalService.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.prescriptionTemplateItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.prescriptionTemplate.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.adviceTemplate.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // drug (Sprint 4, S4-03) — prescription_item đã xoá ở trên nên an toàn xoá drug ở đây.
      // Gói tiêm mẫu (#341 lát 3a) tham chiếu drug + vaccine — xoá mũi rồi gói trước drug/vaccine.
      await prisma.vaccineEstimateLine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccineEstimate.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinePackTemplateItem.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccinePackTemplate.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccineProduct.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.drug.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // supplier (#146) không bị FK nào tham chiếu — xoá tự do.
      await prisma.supplier.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.codeSequence.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.userSession.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // user_branch tham chiếu user_account (FK RESTRICT) — xoá trước userAccount.
      await prisma.userBranch.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.rolePermission.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.userRole.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.role.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // work_shift_assignment ("Đăng ký ca làm việc" Giai đoạn 2) tham chiếu cả user_account lẫn
      // work_shift (FK RESTRICT) — xoá trước CẢ HAI (trước cả dòng xoá work_shift bên dưới).
      // shift_swap_request ("Đổi ca", #225) tham chiếu work_shift_assignment + user_account — xoá TRƯỚC `workShiftAssignment`.
      await prisma.shiftSwapRequest.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // work_schedule_submission (#225) tham chiếu user_account — xoá trước user_account.
      await prisma.workScheduleSubmission.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.workShiftAssignment.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // leave_request ("Đơn xin nghỉ", #224) tham chiếu user_account + work_shift — xoá trước cả hai.
      await prisma.leaveRequest.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // doctor_room_session (#054) tham chiếu cả user_account lẫn room (FK RESTRICT) — xoá trước cả hai.
      await prisma.doctorRoomSession.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // doctor_availability ("Tạm nghỉ / Đóng ca") tham chiếu user_account (FK RESTRICT) — xoá trước.
      await prisma.doctorAvailability.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Liên thông đơn thuốc (#242 GĐ3): mã/mật khẩu cơ sở + bác sĩ tham chiếu branch/user_account (FK RESTRICT) — xoá trước cả hai.
      await prisma.interopDoctorFacility.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.interopFacilityCredential.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.interopDoctorCredential.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // cashier_shift đã xoá sớm hơn ở trên (cùng cash_voucher/cash_account, xem comment ở đó).
      // Người duyệt quy tắc thuốc thai phụ (#364) trỏ tới user_account.
      await prisma.ingredientDoseRule.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.pregnancyDrugRule.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.userAccount.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // warehouse (#146) tham chiếu department (FK RESTRICT, tuỳ chọn) — xoá trước department.
      await prisma.warehouse.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // department (mở rộng ADM-01) tham chiếu tenant (FK RESTRICT); user_account.department_id
      // tham chiếu department — đã xoá userAccount ở trên nên an toàn xoá department ở đây.
      await prisma.department.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // exam_station (#055) tham chiếu room (FK RESTRICT) — xoá trước room.
      await prisma.examStation.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // room/tenant_setting (S2-07) — xoá trước tenant, appointment đã xoá ở trên nên room không
      // còn bị FK RESTRICT nào tham chiếu tới.
      await prisma.room.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // floor (#055) tham chiếu bởi room.floor_id (FK RESTRICT) — xoá sau room.
      await prisma.floor.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // work_shift (#101) — work_shift_assignment đã xoá ở trên (tham chiếu tới bảng này), giờ xoá tự do.
      await prisma.workShift.deleteMany({ where: { tenantId: { in: tenantIds } } });
      // Danh mục RIÊNG THEO TENANT (docs/DECISIONS.md #230): dị nguyên tham chiếu nhóm dị nguyên (patient_allergen đã xoá ở trên) nên xoá dị nguyên TRƯỚC nhóm.
      // Chi nhánh (#231): branch xoá sau mọi bảng gắn chi nhánh, user_session và user_account (đã xoá ở trên).
      await prisma.branch.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.allergen.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.allergenGroup.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.referenceCatalog.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccineDose.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.vaccine.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.drugInteraction.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.tenantSetting.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    },
  };
}
