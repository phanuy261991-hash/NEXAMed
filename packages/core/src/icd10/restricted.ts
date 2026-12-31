/**
 * Mã bệnh hạn chế xem đi kèm phần mềm (docs/DECISIONS.md #373): HIV, bệnh lây qua đường tình dục, phá thai. Phòng khám bổ sung thêm được, không bỏ được mã ở đây.
 * Khai mã nhóm (`A50`) là gồm mọi mã con (`A50.1`).
 */
export type RestrictedIcd10Group = 'HIV' | 'STI' | 'ABORTION';

export const RESTRICTED_ICD10_DEFAULTS: Readonly<Record<RestrictedIcd10Group, readonly string[]>> = {
  HIV: ['B20', 'B21', 'B22', 'B23', 'B24', 'F02.4', 'O98.7', 'R75', 'Z11.4', 'Z20.6', 'Z21', 'Z71.7', 'Z83.0'],
  STI: [
    'A50', 'A51', 'A52', 'A53', 'A54', 'A55', 'A56', 'A57', 'A58', 'A59', 'A60', 'A63', 'A64', 'O98.1', 'O98.2', 'O98.3',
    // Mã biểu hiện của giang mai, lậu.
    'I98.0', 'K67.1', 'K67.2', 'M03.1', 'M73.0', 'M73.1', 'N29.0', 'N74.2', 'N74.3',
  ],
  ABORTION: ['O04', 'O05', 'O06', 'O07'],
};

const DEFAULT_CODES = Object.values(RESTRICTED_ICD10_DEFAULTS).flat();

/** Mọi mã gốc đang hạn chế: mặc định và phòng khám thêm. */
export const restrictedIcd10Prefixes = (clinicCodes: readonly string[] = []): string[] => [...DEFAULT_CODES, ...clinicCodes];

export const isRestrictedIcd10 = (code: string, clinicCodes: readonly string[] = []): boolean => restrictedIcd10Prefixes(clinicCodes).some((c) => code.startsWith(c));
