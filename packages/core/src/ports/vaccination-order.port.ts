/**
 * Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a): ký chỉ định và Hoàn tất khám là 2 bước riêng (chủ dự án chốt 17/12/2026). Module lượt khám không import
 * module tiêm chủng — gọi qua port này, chạy TRONG transaction của Hoàn tất khám / Huỷ khám (`tx` là transaction Prisma đang mở; adapter không tự mở transaction).
 */
export interface VaccinationOrderEncounterInput {
  tenantId: string;
  branchId: string;
  encounterId: string;
  actorId: string;
}

export interface VaccinationOrderEncounterPort {
  /** Hoàn tất khám: phiếu nháp rỗng tự bỏ; còn phiếu nháp có mũi → ném `VaccinationOrderDraftPendingError` (chặn và nhắc ký hoặc xoá mũi). */
  assertNoPendingDraft(tx: unknown, input: VaccinationOrderEncounterInput): Promise<void>;
  /**
   * Huỷ lượt khám (sau khi hoá đơn chưa thu đã đóng): bỏ phiếu nháp, huỷ mũi của phiếu đã ký mà tiền chưa thu (mũi gói trả về gói). Mũi tiêm lẻ đã thu giữ nguyên chờ hoàn tiền.
   */
  releaseForCancelledEncounter(tx: unknown, input: VaccinationOrderEncounterInput): Promise<void>;
}

export const VACCINATION_ORDER_ENCOUNTER_PORT = Symbol('VACCINATION_ORDER_ENCOUNTER_PORT');
