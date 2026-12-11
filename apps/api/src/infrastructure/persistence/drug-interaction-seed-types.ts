/** Một bên của cặp tương tác nạp sẵn: nhãn hiển thị như văn bản gốc + tên hoạt chất đơn lẻ dùng để so khớp. */
export interface DrugInteractionSeedSide {
  readonly label: string;
  readonly names: readonly string[];
}

/** Một cặp tương tác tầng Bộ Y tế (docs/DECISIONS.md #338). `ref` = mã nguồn ổn định, khoá để nâng cấp cập nhật nội dung mà giữ nguyên cờ tạm tắt của phòng khám. */
export interface DrugInteractionSeed {
  readonly ref: string;
  readonly a: DrugInteractionSeedSide;
  readonly b: DrugInteractionSeedSide;
  readonly conditional: boolean;
  readonly mechanism: string | null;
  readonly consequence: string | null;
  readonly management: string | null;
}
