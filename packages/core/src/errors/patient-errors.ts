import { DomainError } from './domain-error';

/** DB trả unique violation trên `(tenant_id, national_id_hash)` — chặn trùng CCCD (PAT-03). */
export class PatientDuplicateNationalIdError extends DomainError {
  readonly code = 'PATIENT_DUPLICATE_NATIONAL_ID';

  constructor() {
    super('Đã có bệnh nhân khác dùng số CCCD/CMND này trong phòng khám.');
  }
}

/**
 * Upload ảnh đại diện (docs/DECISIONS.md #034) không hợp lệ — sai định dạng (kiểm magic byte,
 * không tin `Content-Type`, xem `sniffImageExtension`) hoặc vượt kích thước cho phép.
 */
export class InvalidPhotoError extends DomainError {
  readonly code = 'PATIENT_INVALID_PHOTO';

  constructor(message: string) {
    super(message);
  }
}

/** S5-06, PAT-04 — hồ sơ đã bị gộp vào hồ sơ khác (`merged_into_id` khác null): không gộp lại được, không tạo lượt khám mới được. */
export class PatientAlreadyMergedError extends DomainError {
  readonly code = 'PATIENT_ALREADY_MERGED';

  constructor() {
    super('Hồ sơ này đã được gộp vào hồ sơ khác, không thể thao tác.');
  }
}

/**
 * Gộp hồ sơ khi CẢ HAI hồ sơ đều có ví tạm ứng và ví của hồ sơ nguồn còn tiền — chặn (409), không tự chuyển số dư giữa 2 ví
 * (sổ ví chưa có loại giao dịch chuyển ví). Người dùng tất toán ví nguồn, nạp lại vào ví hồ sơ giữ lại rồi gộp.
 */
export class PatientMergeSourceWalletHasBalanceError extends DomainError {
  readonly code = 'PATIENT_MERGE_SOURCE_WALLET_HAS_BALANCE';

  constructor(readonly balance: number) {
    super(`Hồ sơ trùng còn ${balance.toLocaleString('vi-VN')} đ trong ví tạm ứng. Tất toán ví này rồi nạp lại vào ví của hồ sơ giữ lại, sau đó gộp.`);
  }
}

/** Công tắc "Áp dụng BHYT" đang TẮT (S2-04, #243) — thêm/sửa/xoá thẻ BHYT bị từ chối. 409. */
export class InsuranceDisabledError extends DomainError {
  readonly code = 'INSURANCE_DISABLED';

  constructor() {
    super('Phòng khám chưa bật "Áp dụng BHYT" ở Cấu hình phòng khám.');
  }
}

/** Loại phòng khám của chi nhánh đang làm việc không có chức năng này (gói Nhi N1, #330) — vd. ghi tiền sử sinh/vòng đầu ở chi nhánh Đa khoa. 409. */
export class SpecialtyNotEnabledError extends DomainError {
  readonly code = 'SPECIALTY_NOT_ENABLED';

  constructor() {
    super('Loại phòng khám của chi nhánh này không có chức năng này.');
  }
}
