import type { CreateIngredientDoseRuleRequest } from '@nexamed/shared';

/**
 * Bộ quy tắc mặc định "Liều trẻ em" (docs/DECISIONS.md #366). Mỗi dòng phải đọc được số liều ở BẢN GỐC tài liệu (Dược thư Quốc gia Việt Nam, WHO, nhãn thuốc), ghi rõ tên tài liệu và trang,
 * bác sĩ xem lại trước khi phát hành. CHƯA có dữ liệu: để trống, không điền theo trí nhớ. `ref` là mã ổn định của dòng, không đổi giữa các bản.
 */
export type IngredientDoseSeed = CreateIngredientDoseRuleRequest & { readonly ref: string };

/** Số bản, hiện cho phòng khám lúc duyệt. Đổi nội dung bất kỳ dòng nào thì tăng số bản. */
export const INGREDIENT_DOSE_DEFAULT_VERSION = 'Bản 1, 01/2027';

export const INGREDIENT_DOSE_DEFAULT_SEED: readonly IngredientDoseSeed[] = [];
