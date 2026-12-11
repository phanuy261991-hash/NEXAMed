/** Một hoạt chất trong kho mặc định (docs/DECISIONS.md #338). `atc`/`group` null = chưa có / không thuộc nhóm nào. */
export interface ActiveIngredientSeed {
  readonly name: string;
  readonly altNames: readonly string[];
  readonly atc: string | null;
  readonly group: string | null;
}

/** Một Nhóm dị ứng chéo mặc định: `code` cố định nguồn, `altNames` khớp dị nguyên viết tên khác. */
export interface CrossAllergyGroupSeed {
  readonly code: string;
  readonly name: string;
  readonly altNames: readonly string[];
}
