import type { PrescriptionComplianceIssue } from '../prescription/prescription-compliance';
import { DomainError } from './domain-error';

/**
 * Kê đơn (Sprint 4, S4-01→04) — tạo/sửa dòng thuốc khi lượt khám chưa từng vào `IN_CONSULTATION`
 * và cũng chưa `COMPLETED` (còn `SCHEDULED`/`CHECKED_IN`) hoặc đã `CANCELLED`/`NO_SHOW`. Cùng điều
 * kiện với `EncounterNotInConsultationError` của `diagnosis`/`clinical_note` (cho sửa sau khi
 * `COMPLETED`, .claude/docs/clinical-workflow.md) — tái dùng nguyên lớp đó ở service, không tạo
 * lỗi riêng trùng lặp.
 */

/**
 * Kê đơn khi chưa có chẩn đoán chính (.claude/docs/clinical-workflow.md: "Tạo được khi encounter ở
 * IN_CONSULTATION và đã có chẩn đoán chính"). Không map trong `DOMAIN_ERROR_STATUS` → 422 mặc định
 * (vi phạm quy tắc nghiệp vụ, không phải xung đột trạng thái đồng thời).
 */
export class PrescriptionRequiresDiagnosisError extends DomainError {
  readonly code = 'PRESCRIPTION_REQUIRES_DIAGNOSIS';

  constructor() {
    super('Phải có chẩn đoán chính trước khi kê đơn thuốc.');
  }
}

/**
 * Ký đơn khi chưa có dòng thuốc nào — chặn tạo "đơn rỗng". 422 mặc định.
 */
export class PrescriptionEmptyError extends DomainError {
  readonly code = 'PRESCRIPTION_EMPTY';

  constructor() {
    super('Đơn thuốc phải có ít nhất một dòng thuốc trước khi ký.');
  }
}

/**
 * Sửa dòng thuốc trên đơn ĐÃ ký (`signedAt != null`) — lớp phòng thủ ở tầng service, DB có trigger
 * C8 chặn cứng ở tầng thấp hơn (xem migration). Sửa đơn đã ký phải qua `amend()` (đính chính, bắt
 * buộc lý do), không sửa tại chỗ như `diagnosis`/`clinical_note` (2 bảng đó chưa có khái niệm ký ở
 * v1). 409 — xung đột với trạng thái hiện có (đơn đã khoá), không phải lỗi input.
 */
export class PrescriptionAlreadySignedError extends DomainError {
  readonly code = 'PRESCRIPTION_ALREADY_SIGNED';

  constructor() {
    super('Đơn thuốc đã ký, không thể sửa trực tiếp — dùng chức năng "Sửa đơn" để đính chính.');
  }
}

/** DB trả unique violation trên `(tenant_id, code)` của `drug` — trùng mã thuốc trong cùng phòng khám. */
export class DrugDuplicateCodeError extends DomainError {
  readonly code = 'DRUG_DUPLICATE_CODE';

  constructor() {
    super('Mã thuốc này đã tồn tại trong danh mục.');
  }
}

/** Kho Thuốc GĐ5 — DB trả unique violation trên `(tenant_id, shortcut_code)` của `drug` — trùng gõ
 * tắt tìm thuốc trong cùng phòng khám. */
export class DrugDuplicateShortcutCodeError extends DomainError {
  readonly code = 'DRUG_DUPLICATE_SHORTCUT_CODE';

  constructor() {
    super('Mã gõ tắt này đã được gán cho thuốc khác.');
  }
}

/**
 * Đổi `drug.isBatchManaged` khi mặt hàng đang còn tồn kho (bất kỳ kho nào) — chặn để tránh tồn cũ
 * bị "kẹt" dưới khoá lô/phi-lô cũ, không còn nhìn thấy được sau khi đổi cờ (sự cố thật đã gặp với
 * dữ liệu test Playwright, 21/09/2026: 2 dòng tồn theo lô còn nguyên trong khi cờ đã đổi sang
 * phi-lô, phát thuốc báo "không đủ tồn" dù kho có hàng). 409 — xung đột với trạng thái hiện có.
 */
export class DrugBatchManagementChangeBlockedError extends DomainError {
  readonly code = 'DRUG_BATCH_MANAGEMENT_CHANGE_BLOCKED';

  constructor() {
    super('Không thể đổi "Quản lý theo lô" khi mặt hàng đang còn tồn kho — cần xuất/kiểm kê hết tồn trước.');
  }
}

/**
 * Đổi `drug.baseUnitCode` (đơn vị cơ sở) khi mặt hàng đang còn tồn kho — chặn vì mọi số tồn, thẻ
 * kho và giá vốn đều lưu theo đơn vị cơ sở: đổi đơn vị mà không đổi số lượng sẽ làm hiểu sai toàn
 * bộ tồn đã lưu (docs/DECISIONS.md #275). 409 — xung đột với trạng thái tồn kho hiện có, cùng
 * nhóm `DRUG_BATCH_MANAGEMENT_CHANGE_BLOCKED`.
 */
export class DrugBaseUnitChangeBlockedError extends DomainError {
  readonly code = 'DRUG_BASE_UNIT_CHANGE_BLOCKED';

  constructor() {
    super('Không thể đổi "Đơn vị nhỏ nhất" khi mặt hàng đang còn tồn kho — cần xuất/kiểm kê hết tồn trước.');
  }
}

/**
 * Kho Thuốc GĐ5 — ký đơn khi có dòng thuốc vượt tổng tồn kho toàn phòng khám VÀ tenant đã bật
 * "Chặn kê vượt tồn" (`prescriptionStockBlockEnabled=true`). Mặc định (tắt) chỉ CẢNH BÁO MỀM
 * (`prescription.warnings`, kind `stock_insufficient`) — lỗi này chỉ ném khi công tắc đã bật. Không
 * map trong `DOMAIN_ERROR_STATUS` → 422 mặc định, cùng nhóm `STOCK_ISSUE_INSUFFICIENT_STOCK`/
 * `STOCK_TRANSFER_INSUFFICIENT_STOCK` (vi phạm quy tắc nghiệp vụ "đủ tồn", không phải xung đột
 * trạng thái đồng thời).
 */
export class PrescriptionStockInsufficientError extends DomainError {
  readonly code = 'PRESCRIPTION_STOCK_INSUFFICIENT';
  readonly details: { drugId: string; drugName: string; required: number; onHand: number }[];

  constructor(shortages: { drugId: string; drugName: string; required: number; onHand: number }[]) {
    super('Có thuốc trong đơn vượt tồn kho hiện có — không thể ký đơn khi "Chặn kê vượt tồn" đang bật.');
    this.details = shortages;
  }
}

/**
 * "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — client gửi dòng
 * `freeTextDrugName` trong khi tenant CHƯA bật `allowFreeTextPrescriptionEnabled`. Chặn bypass qua
 * gọi API thẳng (không qua `DrugPicker.tsx`, nơi nút đã tự ẩn khi tắt). 422 mặc định — vi phạm quy
 * tắc nghiệp vụ, không phải xung đột trạng thái đồng thời.
 */
export class PrescriptionFreeTextDisabledError extends DomainError {
  readonly code = 'PRESCRIPTION_FREE_TEXT_DISABLED';

  constructor() {
    super('Phòng khám chưa bật "Kê thuốc tự do, không qua danh mục" — không thể thêm dòng thuốc ngoài danh mục.');
  }
}

/**
 * "Bỏ qua cảnh báo này cho đơn hiện tại" (#228) — khoá cảnh báo gửi lên không phải một cảnh báo trùng hoạt chất đang
 * hiển thị trên đơn nháp (cảnh báo dị ứng/tồn kho không bỏ qua được). 422 mặc định.
 */
export class PrescriptionWarningNotAcknowledgeableError extends DomainError {
  readonly code = 'PRESCRIPTION_WARNING_NOT_ACKNOWLEDGEABLE';

  constructor() {
    super('Chỉ bỏ qua được cảnh báo trùng hoạt chất đang hiển thị trên đơn này.');
  }
}

/**
 * Quy tắc liều của một thuốc không hợp lệ khi lưu (#334): hai dòng chồng khoảng tuổi + cân nặng (một bệnh nhân khớp cả hai), hoặc có quy tắc theo mg mà thuốc chưa khai hàm lượng. 422.
 */
export class DrugDoseRuleInvalidError extends DomainError {
  readonly code = 'DRUG_DOSE_RULE_INVALID';

  constructor(message: string) {
    super(message);
  }
}

/**
 * "Chặn ký khi liều vi phạm quy tắc" (#334) — phòng khám bật `prescriptionDoseBlockEnabled` và đơn có chống chỉ định theo tuổi hoặc liều vượt mức tối đa. Chặn lúc KÝ/đính chính;
 * `details` mang thông điệp từng vi phạm để web nêu đúng dòng nào. 422 mặc định.
 */
export class PrescriptionDoseViolationError extends DomainError {
  readonly code = 'PRESCRIPTION_DOSE_VIOLATION';

  readonly details: { drugId: string; drugName: string; message: string }[];

  constructor(violations: { drugId: string; drugName: string; message: string }[]) {
    super(`Không ký được: đơn vi phạm quy tắc liều của phòng khám. ${violations.map((v) => v.message).join(' ')}`);
    this.details = violations;
  }
}

/**
 * Bỏ qua cảnh báo tương tác chống chỉ định mà không nêu lý do khi phòng khám bật "Chặn ký" (#338) — các trường hợp khác lý do không bắt buộc. 422 mặc định.
 */
export class PrescriptionInteractionReasonRequiredError extends DomainError {
  readonly code = 'PRESCRIPTION_INTERACTION_REASON_REQUIRED';

  constructor() {
    super('Phòng khám đang bật "Chặn ký": bỏ qua cặp thuốc chống chỉ định cần nhập lý do.');
  }
}

/**
 * "Chặn ký khi có chống chỉ định tương tác" (#338) — phòng khám bật `prescriptionInteractionBlockEnabled` và đơn còn cặp Chống chỉ định chưa được bỏ qua kèm lý do.
 * `details` nêu từng cặp để web chỉ đúng dòng. 422 mặc định.
 */
export class PrescriptionInteractionBlockedError extends DomainError {
  readonly code = 'PRESCRIPTION_INTERACTION_BLOCKED';

  readonly details: { label: string; drugNames: string[] }[];

  constructor(pairs: { label: string; drugNames: string[] }[]) {
    super(`Không ký được: đơn có cặp thuốc chống chỉ định phối hợp (${pairs.map((p) => p.label).join('; ')}). Hãy đổi thuốc hoặc bỏ qua cảnh báo kèm lý do.`);
    this.details = pairs;
  }
}

/**
 * "Chặn kê liều lẻ cho thuốc không chia được" (#241) — tenant bật `prescriptionSplitBlockEnabled` và đơn có dòng
 * thuốc `is_splittable=false` kê liều lẻ (¼, ½...). Chặn lúc KÝ/đính chính (cùng khuôn `PrescriptionStockInsufficientError`),
 * `details` mang danh sách thuốc vi phạm để FE nêu đúng dòng nào. 422 mặc định (vi phạm quy tắc nghiệp vụ).
 */
export class PrescriptionNonSplittableDoseError extends DomainError {
  readonly code = 'PRESCRIPTION_NON_SPLITTABLE_DOSE';
  readonly details: { drugId: string; drugName: string }[];

  constructor(drugs: { drugId: string; drugName: string }[]) {
    super('Có thuốc không chia nhỏ được đang kê liều lẻ — không thể ký đơn khi "Chặn kê liều lẻ" đang bật.');
    this.details = drugs;
  }
}

/**
 * Ký đơn khi còn dòng thuốc CHƯA nhập liều (#241) — đơn nháp được lưu ngay khi vừa thêm thuốc nên có thể có dòng liều
 * trống; ký thì mọi dòng phải có liều ít nhất 1 buổi. `details` liệt kê thuốc còn thiếu. 422 mặc định.
 */
export class PrescriptionItemMissingDoseError extends DomainError {
  readonly code = 'PRESCRIPTION_ITEM_MISSING_DOSE';
  readonly details: { drugId: string | null; drugName: string }[];

  constructor(drugs: { drugId: string | null; drugName: string }[]) {
    super('Có thuốc chưa nhập liều dùng — nhập ít nhất 1 buổi trong ngày (Sáng/Trưa/Chiều/Tối) cho mọi thuốc trước khi ký đơn.');
    this.details = drugs;
  }
}

/** Ký hoặc đính chính đơn còn thiếu nội dung bắt buộc của Thông tư 26/2025/TT-BYT — `issues` liệt kê ĐỦ mọi mục phải bổ sung trong một lần. 422 mặc định. */
export class PrescriptionNotCompliantError extends DomainError {
  readonly code = 'PRESCRIPTION_NOT_COMPLIANT';

  constructor(readonly issues: PrescriptionComplianceIssue[]) {
    super(`Chưa ký được đơn: ${issues.map((i) => i.message).join(' ')}`);
  }
}

/** Mặt hàng đánh dấu "Chỉ dùng nội bộ, không bán" (docs/DECISIONS.md #297, cả Thuốc lẫn Vật tư) KHÔNG được kê đơn — chỉ nhập kho, xuất dùng nội bộ và tiêu hao cho dịch vụ. */
export class DrugInternalUseOnlyError extends DomainError {
  readonly code = 'DRUG_INTERNAL_USE_ONLY';

  constructor(readonly drugNames: string[]) {
    super(`Không kê đơn được mặt hàng chỉ dùng nội bộ: ${drugNames.join(', ')}.`);
  }
}
